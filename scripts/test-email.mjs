import {mkdir,readFile,writeFile} from "node:fs/promises";
import {letter,welcomeVerses} from "../dist/mail.mjs";
import {z} from "zod";
import {text} from "node:stream/consumers";
const key=(await text(process.stdin)).trim();
const email=z.email().safeParse(process.argv[2]?.trim());
if (!email.success || !/^re_[\w-]+$/.test(key)) {
  console.error("Check the email address and Resend key format.");
  process.exit(1);
}
await mkdir(".data",{recursive:true});
const cursor=".data/welcome-preview-index";
const index=Number(await readFile(cursor,"utf8").catch(()=>"0"))||0;
const message=letter("welcome","http://localhost:3000",{practice_index:index});
try {
  const response=await fetch("https://api.resend.com/emails",{
    method:"POST",redirect:"error",signal:AbortSignal.timeout(15000),
    headers:{Authorization:"Bearer "+key,"Content-Type":"application/json"},
    body:JSON.stringify({...message,subject:"[Test] "+message.subject,from:"PrepMate <onboarding@resend.dev>",to:[email.data]})
  });
  if(response.ok) {
    await writeFile(cursor,String((index+1)%welcomeVerses.length));
    console.log("Resend accepted the welcome email. Check your inbox and spam folder.");
  }
  else {
    console.error("Resend returned HTTP "+response.status+". Check the registered email and sending key.");
    process.exitCode=1;
  }
} catch {
  console.error("Could not confirm delivery. Check Resend logs before retrying.");
  process.exitCode=1;
}
