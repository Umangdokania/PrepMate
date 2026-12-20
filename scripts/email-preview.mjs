import {letter} from "../dist/mail.mjs";
import {mkdir,writeFile} from "node:fs/promises";
await mkdir("docs/emails",{recursive:true});
const samples={report:{score:78,skills:[{skill:"SQL joins",score:78}],attempted:3,skipped:1},interview_id:"example"};
const escape=s=>s.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
let page='<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>PrepMate email previews</title><style>body{margin:auto;padding:24px;font:16px system-ui;color:#19264a;background:#f1f4fc;max-width:1160px}main{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,460px),1fr));gap:22px}iframe,textarea{width:100%;border:none}iframe{height:790px}textarea{height:150px}summary{cursor:pointer;color:#394fba}</style><h1>PrepMate emails</h1><p>Sample results only. Buttons are disabled in this preview.</p><main>';
for(const kind of ["confirm","welcome","magic","reset","interview","quiz"]){
 const {subject,html}=letter(kind,"https://example.org",kind==="interview"?samples:kind==="quiz"?{correct:true,skill:"SQL joins"}:{});
 const auth=["confirm","magic","reset"].includes(kind);
 if(auth)await writeFile("docs/emails/"+kind+".html",html);
 page+='<section><h2>'+subject+'</h2>'+(auth?'<details><summary>Supabase HTML · select and copy</summary><textarea readonly>'+escape(html)+'</textarea></details>':'')+'<iframe sandbox title="'+subject+'" srcdoc="'+escape(html.replace(/ href="[^"]+"/g,""))+'"></iframe></section>';
}
await writeFile("docs/emails/preview.html",page+"</main></html>");
