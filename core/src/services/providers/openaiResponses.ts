import type OpenAI from 'openai';
import { AGENT_MAX_DURATION_MS, AGENT_MAX_TOOL_STEPS, buildAgentTimeoutSummary, isAgentTimeout, runProviderCall, runTool, serializeToolResult, buildSystemInstruction } from '../agentTools';
import type { AgentOpts, AgentResult, ToolStep } from '../agentTools';

/** The same agent loop as openaiCompatible.ts, for models that need the Responses API. */
export function createOpenAIResponsesAgent(client: OpenAI) {
  return async function runAgent(opts: AgentOpts): Promise<AgentResult> {
    const { modelId, history, prompt, tools, ctx, onStep, onUsage } = opts;
    let inputTokens = 0, outputTokens = 0, cachedInputTokens = 0;
    const usageTotals = () => ({ inputTokens, outputTokens, cachedInputTokens });
    const stoppedNote = '\n\nStopped to protect your usage. You can continue after your usage window resets.';

    const input: any[] = [
      ...history.map((h) => ({ role: h.role === 'model' ? 'assistant' : 'user', content: h.text })),
      { role: 'user', content: prompt },
    ];
    const responseTools = tools.map((t) => ({ type: 'function' as const, name: t.name, description: t.description, parameters: t.parameters as any, strict: false }));
    const steps: ToolStep[] = [];
    let iterations = 0;
    const deadlineAt = Date.now() + AGENT_MAX_DURATION_MS;
    const maxSteps = opts.ctx.maxToolSteps ?? AGENT_MAX_TOOL_STEPS;
    const timedOut = () => ({ text: buildAgentTimeoutSummary(steps), steps, ...usageTotals() });

    while (iterations < maxSteps) {
      if (Date.now() >= deadlineAt) return timedOut();
      let response: any;
      try {
        response = await runProviderCall(
          () => client.responses.create({
            model: modelId,
            instructions: buildSystemInstruction(ctx.readOnly),
            input,
            // Nothing is kept on OpenAI's side; the reasoning is sent back with each step instead.
            store: false,
            include: ['reasoning.encrypted_content'],
            reasoning: { effort: 'low' },
            ...(responseTools.length ? { tools: responseTools } : {}),
          } as any),
          deadlineAt
        );
      } catch (error) {
        if (isAgentTimeout(error)) return timedOut();
        throw error;
      }

      const usage = response.usage;
      const stepInput = usage?.input_tokens ?? 0, stepOutput = usage?.output_tokens ?? 0;
      const cached = usage?.input_tokens_details?.cached_tokens ?? 0;
      inputTokens += stepInput; outputTokens += stepOutput; cachedInputTokens += cached;

      const output: any[] = response.output ?? [];
      const text = output
        .filter((item) => item.type === 'message')
        .flatMap((item) => item.content ?? [])
        .filter((part) => part.type === 'output_text')
        .map((part) => part.text)
        .join('\n');

      if (onUsage?.({ inputTokens: stepInput, outputTokens: stepOutput, cachedInputTokens: cached }) === false) {
        return { text: (text || buildAgentTimeoutSummary(steps)) + stoppedNote, steps, ...usageTotals() };
      }

      const calls = output.filter((item) => item.type === 'function_call');
      if (!calls.length) return { text: text || 'No response generated.', steps, ...usageTotals() };

      input.push(...output);
      for (const call of calls) {
        let args: Record<string, unknown> = {};
        try { args = JSON.parse(call.arguments || '{}'); } catch { /* the tool reports what is missing */ }
        const { result, step } = await runTool(call.name, args, ctx);
        steps.push(step);
        onStep?.(step);
        input.push({ type: 'function_call_output', call_id: call.call_id, output: serializeToolResult(result) });
      }

      iterations += 1;
      if (iterations === maxSteps - 2) {
        input.push({ role: 'user', content: 'You have only 2 tool steps remaining. Stop using tools after the next necessary step and provide a concise summary of the work completed.' });
      }
    }

    return timedOut();
  };
}
