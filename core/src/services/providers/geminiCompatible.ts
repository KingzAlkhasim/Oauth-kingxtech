import {
  GoogleGenerativeAI,
  SchemaType,
  type FunctionDeclaration,
  type Tool as GeminiTool,
  type Content,
} from '@google/generative-ai';
import { AGENT_MAX_DURATION_MS, AGENT_MAX_TOOL_STEPS, buildAgentTimeoutSummary, isAgentTimeout, runProviderCall, runTool, serializeToolResult, buildSystemInstruction } from '../agentTools';
import type { AgentOpts, AgentResult, ToolDef, JSONSchemaProp, ToolStep } from '../agentTools';

function toGeminiProp(p: JSONSchemaProp): any {
  if (p.type === 'array') return { type: SchemaType.ARRAY, description: p.description, items: toGeminiProp(p.items!) };
  if (p.type === 'object') return { type: SchemaType.OBJECT, description: p.description, properties: {} };
  return { type: SchemaType.STRING, description: p.description };
}

function toGeminiTool(t: ToolDef): FunctionDeclaration {
  const properties: Record<string, any> = {};
  for (const [k, v] of Object.entries(t.parameters.properties)) properties[k] = toGeminiProp(v);
  return {
    name: t.name,
    description: t.description,
    parameters: { type: SchemaType.OBJECT, properties, required: t.parameters.required },
  };
}

/**
 * Shared implementation for any Gemini-API-compatible client (the paid
 * Gemini models, or Gemma served through the same Gemini API under a
 * separate, genuinely-free-tier key) — same request/response shape either
 * way, just a different bound client. Returns a ready-to-use runAgent
 * function bound to one client.
 */
export function createGeminiCompatibleAgent(genAI: GoogleGenerativeAI, options: { chatOnly?: boolean } = {}) {
  return async function runAgent(opts: AgentOpts): Promise<AgentResult> {
    const { modelId, history, prompt, tools, ctx, onStep, onUsage } = opts;
    const chatOnly = options.chatOnly === true || opts.chatOnly === true;
    let inputTokens=0, outputTokens=0, cachedInputTokens=0;
    const usageTotals=()=>({inputTokens,outputTokens,cachedInputTokens});
    const stoppedNote='\n\nStopped to protect your usage. You can continue after your usage window resets.';
    const geminiTools: GeminiTool[] = chatOnly || !tools.length ? [] : [{ functionDeclarations: tools.map(toGeminiTool) }];

    const model = genAI.getGenerativeModel({
      model: modelId,
      ...(chatOnly ? {} : { ...(geminiTools.length ? { tools: geminiTools } : {}), systemInstruction: buildSystemInstruction(ctx.readOnly) }),
    });
    const geminiHistory: Content[] = history.map((h) => ({ role: h.role, parts: [{ text: h.text }] }));
    const chatOnlyText = [
      buildSystemInstruction(ctx.readOnly),
      history.length ? 'Conversation history:\n' + history.map((turn) => (turn.role === 'model' ? 'Assistant: ' : 'User: ') + turn.text).join('\n') : '',
      'User request:\n' + prompt,
    ].filter(Boolean).join('\n\n');
    const contents: Content[] = chatOnly
      ? [{ role: 'user', parts: [{ text: chatOnlyText }] }]
      : [...geminiHistory, { role: 'user', parts: [{ text: prompt }] }];

    const steps: ToolStep[] = [];
    const deadlineAt = Date.now() + AGENT_MAX_DURATION_MS;
    const maxSteps = opts.ctx.maxToolSteps ?? AGENT_MAX_TOOL_STEPS;

    const generate = () => model.generateContent({ contents });
    let result: Awaited<ReturnType<typeof model.generateContent>>;
    try {
      result = await runProviderCall(generate, deadlineAt);
    } catch (error) {
      if (isAgentTimeout(error)) return { text: buildAgentTimeoutSummary(steps), steps, ...usageTotals() };
      throw error;
    }

    const trackUsage=()=>{const u=result.response.usageMetadata;const input=u?.promptTokenCount??0,output=(u?.candidatesTokenCount??0)+(/^gemini-(4-|helium)/.test(modelId)?((u as any)?.thoughtsTokenCount??0):0),cached=u?.cachedContentTokenCount??0;inputTokens+=input;outputTokens+=output;cachedInputTokens+=cached;return onUsage?.({inputTokens:input,outputTokens:output,cachedInputTokens:cached});};
    if(trackUsage()===false)return {text:((result.response.candidates?.[0]?.content?.parts?.map((part)=>('text' in part ? part.text : '')??'').filter(Boolean).join('\n'))||buildAgentTimeoutSummary(steps))+stoppedNote,steps,...usageTotals()};
    let call = result.response.functionCalls()?.[0];
    let iterations = 0;

    while (call && iterations < maxSteps) {
      if (Date.now() >= deadlineAt) return { text: buildAgentTimeoutSummary(steps), steps, ...usageTotals() };

      const modelContent = result.response.candidates?.[0]?.content;
      if (!modelContent) {
        throw new Error('Gemini provider returned no candidate content.');
      }
      contents.push(modelContent);

      // A model may ask for several tools in one turn, and each one needs its own answer.
      const userParts: Content['parts'] = [];
      for (const requested of result.response.functionCalls() ?? [call]) {
        const { result: toolResult, step } = await runTool(
          requested.name,
          (requested.args ?? {}) as Record<string, unknown>,
          ctx
        );
        steps.push(step);
        onStep?.(step);
        const id = (requested as { id?: string }).id;
        userParts.push({
          functionResponse: {
            ...(id ? { id } : {}),
            name: requested.name,
            response: { result: serializeToolResult(toolResult) },
          },
        } as Content['parts'][number]);
      }

      iterations += 1;
      if (iterations === maxSteps - 2) {
        userParts.push({
          text: 'You have only 2 tool steps remaining. Stop using tools after the next necessary step and provide a concise summary of the work completed.',
        });
      }

      // Gemini requires functionResponse parts to be in a user turn. Do not use
      // chat.sendMessage here: that path produced production 400s with role "function".
      contents.push({ role: 'user', parts: userParts });

      try {
        result = await runProviderCall(generate, deadlineAt);
      } catch (error) {
        if (isAgentTimeout(error)) return { text: buildAgentTimeoutSummary(steps), steps, ...usageTotals() };
        throw error;
      }
      if(trackUsage()===false)return {text:buildAgentTimeoutSummary(steps)+stoppedNote,steps,...usageTotals()};
      call = result.response.functionCalls()?.[0];
    }

    // `call` still set here means the tool step limit was reached with work left.
    if (call || Date.now() >= deadlineAt) return { text: buildAgentTimeoutSummary(steps), steps, ...usageTotals() };
    return { text: result.response.text() || 'No response generated.', steps, ...usageTotals() };
  };
}
