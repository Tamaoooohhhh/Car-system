export function toolCallsAllowed(toolCalls, declaredTools) {
  if (!Array.isArray(toolCalls) || toolCalls.length === 0 || !Array.isArray(declaredTools)) return false
  const allowedNames = new Set(declaredTools.map((tool) => tool?.function?.name).filter((name) => typeof name === 'string'))
  return toolCalls.every((toolCall) =>
    typeof toolCall?.id === 'string' &&
    toolCall.type === 'function' &&
    typeof toolCall.function?.name === 'string' &&
    typeof toolCall.function.arguments === 'string' &&
    allowedNames.has(toolCall.function.name),
  )
}
