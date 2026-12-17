/** LINE's share link: opens the LINE app (or its web page) with the text ready to send. */
export function lineShareUrl(text: string, url: string): string {
  return `https://line.me/R/msg/text/?${encodeURIComponent(`${text}\n${url}`)}`;
}
