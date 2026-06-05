const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
const EMBED_BASE = "https://apiplayer.ru";

async function test() {
  const path = `/embed/movie/550`; // Fight Club TMDB 550
  const url = `${EMBED_BASE}${path}`;
  console.log('Fetching:', url);
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": UA },
      redirect: "follow",
    });
    console.log('Response Status:', res.status);
    const html = await res.text();
    console.log('HTML Length:', html.length);
    console.log('HTML preview (first 1000 chars):', html.substring(0, 1000));
    
    const startMarker = 'window.__MPLAYER__';
    const hasMarker = html.includes(startMarker);
    console.log('Has window.__MPLAYER__:', hasMarker);
    
    if (hasMarker) {
      const match = html.match(/window\.__MPLAYER__\s*=\s*/);
      if (match && match.index !== undefined) {
        const jsonStart = match.index + match[0].length;
        let depth = 0;
        let endIdx = jsonStart;
        for (let i = jsonStart; i < html.length; i++) {
          const ch = html[i];
          if (ch === '{') depth++;
          else if (ch === '}') {
            depth--;
            if (depth === 0) { endIdx = i + 1; break; }
          } else if (ch === '"') {
            i++;
            while (i < html.length && !(html[i] === '"' && html[i - 1] !== '\\')) i++;
          }
        }
        const rawJson = html.substring(jsonStart, endIdx).trim();
        console.log('Extracted config text (first 500 chars):', rawJson.substring(0, 500));
        try {
          const parsed = JSON.parse(rawJson);
          console.log('Parsed config successfully (JSON.parse)! vidsrcProxyUrl:', parsed.vidsrcProxyUrl, 'harvestPollUrl:', parsed.harvestPollUrl);
          
          if (parsed.vidsrcProxyUrl) {
            const fullMasterUrl = parsed.vidsrcProxyUrl.startsWith("http") ? parsed.vidsrcProxyUrl : `${EMBED_BASE}${parsed.vidsrcProxyUrl}`;
            console.log('Fetching master playlist:', fullMasterUrl);
            const mr = await fetch(fullMasterUrl, {
              headers: { "User-Agent": UA, Referer: `${EMBED_BASE}/` },
            });
            console.log('Master playlist status:', mr.status);
            const masterText = await mr.text();
            console.log('Master playlist body (first 500 chars):');
            console.log(masterText.substring(0, 500));
          }
        } catch (err) {
          console.log('JSON.parse failed, attempting Function evaluation...');
          try {
            const parsed = (new Function(`return (${rawJson})`))();
            console.log('Parsed config successfully (new Function)! vidsrcProxyUrl:', parsed.vidsrcProxyUrl, 'harvestPollUrl:', parsed.harvestPollUrl);
          } catch (e2) {
            console.error('Function evaluation failed too:', e2);
          }
        }
      }
    }
  } catch (err) {
    console.error('Error:', err);
  }
}

test();
