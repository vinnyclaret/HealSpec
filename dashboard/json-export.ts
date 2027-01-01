export function jsonText(data: object) {
  return JSON.stringify(data, null, 2).replace(/[<>&\u2028\u2029]/gu,
    char => "\\u" + char.charCodeAt(0).toString(16).padStart(4, "0")) + "\n";
}
