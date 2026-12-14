export type Model = { provider: string; name: string; input: number; output: number; tier: "frontier" | "mid" | "small" };
export const models: Model[] = [
 {provider:"OpenAI",name:"GPT-4o",input:2.5,output:10,tier:"frontier"},
 {provider:"OpenAI",name:"GPT-4o mini",input:0.15,output:0.6,tier:"small"},
 {provider:"Anthropic",name:"Claude 3.5 Sonnet",input:3,output:15,tier:"frontier"},
 {provider:"Anthropic",name:"Claude 3 Haiku",input:0.25,output:1.25,tier:"small"},
 {provider:"Google",name:"Gemini 1.5 Pro",input:1.25,output:5,tier:"frontier"},
 {provider:"Google",name:"Gemini 1.5 Flash",input:0.075,output:0.3,tier:"small"},
 {provider:"Mistral",name:"Mistral Large",input:2,output:6,tier:"frontier"},
 {provider:"Mistral",name:"Mistral Small",input:0.2,output:0.6,tier:"small"},
 {provider:"DeepSeek",name:"DeepSeek Chat",input:0.27,output:1.1,tier:"mid"},
 {provider:"DeepSeek",name:"DeepSeek Reasoner",input:0.55,output:2.19,tier:"frontier"},
 {provider:"Groq",name:"Llama 3.1 8B",input:0.05,output:0.08,tier:"small"},
 {provider:"Groq",name:"Llama 3.1 70B",input:0.59,output:0.79,tier:"mid"}
];
// Prices are illustrative starter values, not verified live quotes. Check official pricing before submission.
