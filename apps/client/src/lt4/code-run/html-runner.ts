// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * HTML/CSS/JS im Code-Block: Die Seite läuft in einem abgeschotteten
 * <iframe sandbox="allow-scripts"> (eigener, leerer Ursprung: kein Zugriff
 * auf LT4-Docs, Cookies oder Speicher der Seite). Ein kleines Vorschaltskript
 * leitet console.log, Fehler und Testergebnisse per postMessage nach außen.
 * Von Web und LT4-Docs-App genutzt (nur relative Importe).
 */

export type HtmlEvent =
  | { type: "out"; stream: "stdout" | "stderr"; text: string }
  | { type: "loaded" }
  | { type: "done"; ok: true }
  | { type: "done"; ok: false; kind: "error" | "input"; error?: string; errorType?: string; line?: number | null; inTest?: boolean };

/** Vorschaltskript: Konsole, Fehler, prompt() mit vorgegebenen Eingaben, Prüfcode. */
function prelude(token: string, stdin: string[], check: string | undefined) {
  const cfg = JSON.stringify({ token, stdin, check: check && check.trim() ? check : null }).replace(/</g, "\\u003c");
  // Eine Zeile: Zeilennummern im Code der Lernenden bleiben gleich
  return `<script>(function(){var C=${cfg};var P=window.parent;function send(m){m.lt4html=C.token;try{P.postMessage(m,"*")}catch(e){}}function ins(v,d){d=d||0;if(typeof v==="string")return d?JSON.stringify(v):v;if(v===null)return"null";if(v===undefined)return"undefined";if(typeof v==="function")return"[Function "+(v.name||"anonym")+"]";if(v instanceof Error)return v.name+": "+v.message;if(typeof Element!=="undefined"&&v instanceof Element)return"<"+v.tagName.toLowerCase()+(v.id?"#"+v.id:"")+">";if(typeof v!=="object")return String(v);if(d>3)return Array.isArray(v)?"[…]":"{…}";try{if(Array.isArray(v))return"[ "+v.map(function(x){return ins(x,d+1)}).join(", ")+" ]";var k=Object.keys(v);return k.length?"{ "+k.map(function(n){return n+": "+ins(v[n],d+1)}).join(", ")+" }":"{}"}catch(e){return String(v)}}function fmt(a){return Array.prototype.map.call(a,function(x){return ins(x)}).join(" ")}var con=window.console;["log","info","debug","table"].forEach(function(n){con[n]=function(){send({type:"out",stream:"stdout",text:fmt(arguments)+"\\n"})}});["warn","error"].forEach(function(n){con[n]=function(){send({type:"out",stream:"stderr",text:fmt(arguments)+"\\n"})}});var inp=C.stdin.slice();window.prompt=function(q){if(inp.length)return inp.shift();return null};window.alert=function(m){send({type:"out",stream:"stdout",text:(m===undefined?"":ins(m))+"\\n"})};window.confirm=function(){return true};var failed=false;window.addEventListener("error",function(e){if(failed)return;send({type:"out",stream:"stderr",text:(e.error&&e.error.name?e.error.name+": "+e.error.message:e.message)+(e.lineno?" (Zeile "+e.lineno+")":"")+"\\n"});if(!loaded){failed=true;send({type:"done",ok:false,kind:"error",error:e.error&&e.error.name?e.error.name+": "+e.error.message:String(e.message),errorType:e.error&&e.error.name||"Error",line:e.lineno||null})}});window.addEventListener("unhandledrejection",function(e){send({type:"out",stream:"stderr",text:"Uncaught (in promise) "+ins(e.reason)+"\\n"})});document.addEventListener("click",function(e){var a=e.target&&e.target.closest&&e.target.closest("a[href]");if(a&&!/^#/.test(a.getAttribute("href")||"")){e.preventDefault();send({type:"out",stream:"stderr",text:"Links öffnen sich in der Vorschau nicht: "+a.getAttribute("href")+"\\n"})}},true);var loaded=false;function AssertionError(m){var e=new Error(m);e.name="AssertionError";return e}function same(a,b){if(Object.is(a,b))return true;try{return typeof a===typeof b&&JSON.stringify(a)===JSON.stringify(b)}catch(e){return false}}window.assert=function(c,m){if(!c)throw AssertionError(m||"Bedingung nicht erfüllt")};window.assertEqual=function(a,b,m){if(!same(a,b))throw AssertionError(m||"Erwartet "+ins(b,1)+", erhalten "+ins(a,1))};window.assertClose=function(a,b,t,m){t=t===undefined?1e-6:t;if(typeof a!=="number"||Math.abs(a-b)>t)throw AssertionError(m||"Erwartet etwa "+ins(b,1)+", erhalten "+ins(a,1))};window.addEventListener("load",function(){loaded=true;send({type:"loaded"});if(failed)return;setTimeout(function(){if(!C.check){send({type:"done",ok:true});return}try{var r=(0,eval)("(async function(){\\n"+C.check+"\\n})()\\n//# sourceURL=test.js");Promise.resolve(r).then(function(){send({type:"done",ok:true})},function(e){send({type:"done",ok:false,kind:"error",error:(e&&e.name?e.name+": "+e.message:String(e)),errorType:e&&e.name||"Error",inTest:true,line:null})})}catch(e){var m=/test\\.js:(\\d+)/.exec(String(e&&e.stack||""));send({type:"done",ok:false,kind:"error",error:(e&&e.name?e.name+": "+e.message:String(e)),errorType:e&&e.name||"Error",inTest:true,line:m?Number(m[1])-1:null})}},30)})})();</script>`;
}

/** Fügt das Vorschaltskript vor allem anderen ein (Zeilen bleiben gleich). */
export function buildHtmlDocument(code: string, token: string, stdin: string[], check?: string) {
  const pre = prelude(token, stdin, check);
  const src = code || "";
  const head = /<head(\s[^>]*)?>/i.exec(src);
  if (head) return src.slice(0, head.index + head[0].length) + pre + src.slice(head.index + head[0].length);
  const html = /<html(\s[^>]*)?>/i.exec(src);
  if (html) return src.slice(0, html.index + html[0].length) + pre + src.slice(html.index + html[0].length);
  const doctype = /^\s*<!doctype[^>]*>/i.exec(src);
  if (doctype) return doctype[0] + pre + src.slice(doctype[0].length);
  return pre + src;
}

export function newHtmlToken() {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

export const HTML_SANDBOX = "allow-scripts";

/**
 * Hört auf Nachrichten eines Rahmens. Nur Nachrichten genau dieses Rahmens
 * mit dem passenden Zufallsschlüssel zählen.
 */
export function listenHtmlFrame(frame: HTMLIFrameElement, token: string, onEvent: (e: HtmlEvent) => void): () => void {
  const handler = (ev: MessageEvent) => {
    if (ev.source !== frame.contentWindow) return;
    const d = ev.data;
    if (!d || d.lt4html !== token) return;
    if (d.type === "out" && (d.stream === "stdout" || d.stream === "stderr")) {
      onEvent({ type: "out", stream: d.stream, text: String(d.text ?? "").slice(0, 20000) });
    } else if (d.type === "loaded") onEvent({ type: "loaded" });
    else if (d.type === "done") {
      if (d.ok) onEvent({ type: "done", ok: true });
      else
        onEvent({
          type: "done",
          ok: false,
          kind: d.kind === "input" ? "input" : "error",
          error: String(d.error ?? ""),
          errorType: String(d.errorType ?? "Error"),
          line: typeof d.line === "number" ? d.line : null,
          inTest: !!d.inTest,
        });
    }
  };
  window.addEventListener("message", handler);
  return () => window.removeEventListener("message", handler);
}

/**
 * Für Tests: unsichtbarer Rahmen, Ereignisse wie beim Worker. stop() entfernt
 * den Rahmen.
 */
export function runHtmlHidden(
  opts: { code: string; stdin: string[]; check?: string },
  onEvent: (e: HtmlEvent) => void,
): { stop: () => void } {
  const token = newHtmlToken();
  const frame = document.createElement("iframe");
  frame.setAttribute("sandbox", HTML_SANDBOX);
  frame.setAttribute("aria-hidden", "true");
  frame.tabIndex = -1;
  Object.assign(frame.style, { position: "fixed", left: "-12000px", top: "0", width: "1024px", height: "768px", border: "0", visibility: "hidden" });
  let stopped = false;
  const unlisten = listenHtmlFrame(frame, token, (e) => {
    if (stopped) return;
    onEvent(e);
    if (e.type === "done") stop();
  });
  function stop() {
    if (stopped) return;
    stopped = true;
    unlisten();
    frame.remove();
  }
  frame.srcdoc = buildHtmlDocument(opts.code, token, opts.stdin, opts.check);
  document.body.appendChild(frame);
  return { stop };
}
