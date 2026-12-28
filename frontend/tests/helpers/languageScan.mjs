import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { compileTemplate, parse } from '@vue/compiler-sfc'
import ts from 'typescript'

/**
 * Finds interface copy that would show the wrong language.
 *
 * The app writes copy as pairs: `t('中文', '日本語')`, `zh ? '中文' : '日本語'`, `{ zh, ja }` or
 * `{ 'zh-CN', 'ja-JP' }`. Every string is collected together with the language its position promises, or
 * no language when it is not part of a pair (hard-coded copy, which is wrong in at least one mode).
 */

const charset = (label, rows, cells) => {
  const decoder = new TextDecoder(label)
  const characters = new Set()
  for (const [from, to] of rows) {
    for (let row = from; row <= to; row += 1) {
      for (let cell = cells[0]; cell <= cells[1]; cell += 1) {
        const text = decoder.decode(new Uint8Array([row, cell]))
        if (text.length === 1 && text !== '�') characters.add(text)
      }
    }
  }
  return characters
}
// The national character sets draw the line: 「权」 is not in the Japanese one, 「権」 is not in the Chinese one.
const JAPANESE = charset('shift_jis', [[0x81, 0x9f], [0xe0, 0xef], [0xfa, 0xfc]], [0x40, 0xfc])
const CHINESE = charset('gbk', [[0xb0, 0xf7]], [0xa1, 0xfe])
const isHan = (character) => /\p{Script=Han}/u.test(character)
const unique = (characters) => [...new Set(characters)].join('')

/** Characters that cannot appear in Japanese text, i.e. simplified Chinese. */
export const chineseOnly = (text) => unique([...text].filter((character) => isHan(character) && !JAPANESE.has(character)))
/** Kana, and kanji that do not exist in simplified Chinese. */
export const japaneseOnly = (text) => unique([...text].filter((character) => /[ぁ-ゖァ-ヺ]/.test(character) || (isHan(character) && !CHINESE.has(character))))

function sourceFiles(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name)
    if (entry.isDirectory()) return sourceFiles(path)
    return /\.(ts|vue)$/.test(entry.name) ? [path] : []
  })
}

/** The code of a file as TypeScript; a .vue file gives its script and its compiled template. */
function codeOf(path) {
  const source = readFileSync(path, 'utf8')
  if (!path.endsWith('.vue')) return [source]
  const { descriptor } = parse(source, { filename: path })
  const blocks = [descriptor.script?.content, descriptor.scriptSetup?.content].filter(Boolean)
  if (descriptor.template) {
    blocks.push(compileTemplate({
      source: descriptor.template.content, filename: path, id: 'scan',
      compilerOptions: { hoistStatic: false, comments: false, expressionPlugins: ['typescript'] },
    }).code)
  }
  return blocks
}

/** Languages promised by the two branches of a condition such as `zh ? … : …` or `v-if="displayMode === 'ja'"`. */
function branchLanguages(node, code) {
  const text = node.getText(code).replace(/[\s()]|_ctx\.|\$setup\.|\$props\./g, '')
  if (/^(props\.)?zh(\.value)?$/.test(text) || /locale(\.value)?==='zh-CN'$/.test(text)) return ['zh', 'ja']
  if (/^(isJaUi|inJapanese)(\.value)?$/.test(text) || /locale(\.value)?==='ja-JP'$/.test(text)) return ['ja', 'zh']
  if (/^displayMode(\.value)?==='ja'(&&.*)?$/.test(text)) return ['ja', undefined]
  if (/^displayMode(\.value)?==='zh'(&&.*)?$/.test(text)) return ['zh', undefined]
  return undefined
}

/** Language promised by a property or variable name. */
function nameLanguage(name) {
  if (['zh', 'zh-CN', 'zhItems'].includes(name)) return 'zh'
  if (['ja', 'ja-JP', 'jaItems'].includes(name) || /[a-z]Ja$/.test(name)) return 'ja'
  return undefined
}

export function collectStrings(root) {
  const found = []
  for (const path of sourceFiles(root)) {
    for (const block of codeOf(path)) {
      const code = ts.createSourceFile('scan.ts', block, ts.ScriptTarget.Latest, true)
      const visit = (node, language) => {
        if (ts.isImportDeclaration(node) || ts.isTypeNode(node)) return
        if (ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) {
          found.push({ file: relative(root, path), text: node.text, language })
          return
        }
        if (ts.isConditionalExpression(node)) {
          const languages = branchLanguages(node.condition, code)
          if (languages) {
            visit(node.whenTrue, languages[0] ?? language)
            visit(node.whenFalse, languages[1] ?? language)
            return
          }
        }
        if (ts.isCallExpression(node) && node.arguments.length === 2 && /(^|\.)t$/.test(node.expression.getText(code))) {
          visit(node.arguments[0], 'zh')
          visit(node.arguments[1], 'ja')
          return
        }
        if ((ts.isPropertyAssignment(node) || ts.isVariableDeclaration(node)) && node.initializer) {
          // Search terms for matching the bank's own spellings, never shown.
          if (['keywords', 'CATEGORY_KEYWORDS'].includes(node.name.text)) return
          visit(node.initializer, nameLanguage(node.name.text ?? '') ?? language)
          return
        }
        // Label tables keep their two languages as a tuple: ['中文', '日本語'].
        if (ts.isArrayLiteralExpression(node) && node.elements.length === 2 && node.elements.every((element) => ts.isStringLiteralLike(element) || ts.isTemplateExpression(element)) && !language) {
          visit(node.elements[0], 'zh')
          visit(node.elements[1], 'ja')
          return
        }
        ts.forEachChild(node, (child) => visit(child, language))
      }
      visit(code, undefined)
    }
  }
  return found
}
