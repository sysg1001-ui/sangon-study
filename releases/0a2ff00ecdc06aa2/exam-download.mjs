export async function readExamData(folder, id) {
  const { archiveHashes } = await import('./archive-hashes.mjs');
  const path = `${folder}/${id}.json`;
  const expected = archiveHashes[path];
  const url = new URL('./' + path, document.baseURI);
  url.searchParams.set('sha', expected);
  const response = await fetch(url);
  if (!response.ok) throw new Error('기출 자료를 읽지 못했습니다.');
  const bytes = await response.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const actual = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  if (actual !== expected) throw new Error('기출 자료 버전이 일치하지 않습니다.');
  return JSON.parse(new TextDecoder().decode(bytes));
}
