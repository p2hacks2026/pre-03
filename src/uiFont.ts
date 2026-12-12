export const UI_FONT = '"M PLUS Rounded 1c", sans-serif';

// Canvas の文字は、フォントが読み込まれる前に描くとそのままテクスチャに残る。
// 日本語のフォントを先に読み込み、あとから表示する天体名や保存名でも使えるようにする。
export function loadCanvasFont() {
  return document.fonts.load(`400 16px ${UI_FONT}`, 'Aa宇宙').catch(() => []);
}
