// Lexical rich text as Payload's richtext-lexical stores it: a root of paragraphs, each paragraph one text node.

const text = (value: string) => ({ type: 'text', text: value, format: 0, detail: 0, mode: 'normal', style: '', version: 1 })
const paragraph = (value: string) => ({ type: 'paragraph', children: [text(value)], direction: 'ltr', format: '', indent: 0, version: 1, textFormat: 0, textStyle: '' })

export const richText = (paragraphs: string[]) => ({
  root: { type: 'root', children: paragraphs.map(paragraph), direction: 'ltr' as const, format: '' as const, indent: 0, version: 1 },
})
