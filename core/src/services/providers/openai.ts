import OpenAI from 'openai';
import { createOpenAICompatibleAgent } from './openaiCompatible';
import { createOpenAIResponsesAgent } from './openaiResponses';
import type { AgentOpts } from '../agentTools';

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

const runChat = createOpenAICompatibleAgent(openai);
const runResponses = createOpenAIResponsesAgent(openai);

// GPT-6.3 can only use tools through OpenAI's Responses API.
export const runOpenAIAgent = (opts: AgentOpts) => (opts.modelId.startsWith('gpt-6.3') ? runResponses(opts) : runChat(opts));
