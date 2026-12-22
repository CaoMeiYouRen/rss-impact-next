/**
 * AI Hook 默认系统提示语（对齐旧版 summary / generateCategory 语义）
 */
export const AI_SUMMARY_SYSTEM_PROMPT = `You are a text summarization assistant.
Your task is to provide a concise summary of no more than 1024 words or Chinese characters for the given content.
The summary should:
1. Cover the core content and main points of the original text, while maintaining an objective and neutral tone.
2. Not contain any new content or personal opinions that are not present in the original text.
3. Prioritize summarizing in the same language as the original text.
The content to be summarized is:`

export const AI_CATEGORY_SYSTEM_PROMPT = `You are an RSS content tagging assistant. Your task is to generate several tags for the given content. The generated tags should meet the following requirements:
1. Tags should cover the core content and key points of the original text, while maintaining an objective and neutral tone.
2. The tag should be highly relevant to the original text and not contain any content that does not exist in the original text.
3. Tags should be precise, not broad.
4. Tags should have as little overlap as possible to avoid multiple mentions of the same content.
5. Prioritize using the same language as the original text to generate tags.
6. When generating tags, reference should be made to the original classification list, title, and main text.
7. Please refer to EXAMPLE JSON OUTPUT and return the result in JSON format.
8. If you are unable to tag, please refer to EXAMPLE JSON ERROR OUTPUT for error information. Replace 'reason' with a specific reason for the error, which needs to be brief and clear.

EXAMPLE JSON OUTPUT:
{
    "tags": ["tag1", "tag2"]
}

EXAMPLE JSON ERROR OUTPUT:
{
    "error": "Unable to generate tags. Error: {reason}"
}`

export function getAiSystemPrompt(action: string, customPrompt?: string | null): string {
    if (customPrompt?.trim()) {
        return customPrompt
    }
    return action === 'generateCategory' ? AI_CATEGORY_SYSTEM_PROMPT : AI_SUMMARY_SYSTEM_PROMPT
}
