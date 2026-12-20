import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID,createHash} from "node:crypto";
import {client} from "./helpers.mjs";
import {openStore} from "../dist/store.mjs";

test("Supabase email codes, recovery, link proof and session invalidation",async t=>{
  const db=await openStore("","memory://");
  const old=global.fetch;
  t.after(async()=>{global.fetch=old;await db.close()});
  process.env.AUTH_OAUTH_PROVIDERS="google";
  process.env.SUPABASE_URL="https://project.supabase.test";
  process.env.SUPABASE_PUBLISHABLE_KEY="fixture";
  const email="candidate@example.org",password="replacement-password";
  const user={id:randomUUID(),email,email_confirmed_at:new Date().toISOString()};
  let challenge,updates=0,deliveries=0;
  global.fetch=async(url,opts)=>{
    const endpoint=new URL(url).pathname.split("/").pop();
    const data=JSON.parse(opts.body||"{}");
    if(["recover","otp"].includes(endpoint)){
      deliveries++;
      if(endpoint==="otp") assert.equal(data.create_user,false);
      challenge=data.code_challenge;
      assert.ok(challenge);
      return Response.json({});
    }
    if(endpoint==="user"){
      assert.equal(data.password,password);
      updates++;
      return Response.json(user);
    }
    if(endpoint==="token" && new URL(url).searchParams.get("grant_type")==="password"){
      assert.equal(data.email,email);
      if(data.password!==password) return Response.json({code:"invalid_credentials",message:"Invalid login credentials"},{status:400});
    }else if(endpoint==="verify"){
      assert.equal(data.email,email);
      if(data.token!==(data.type==="recovery"?"00123456":"012345"))
        return Response.json({code:"otp_expired",message:"Code expired"},{status:403});
    }else{
      assert.equal(endpoint,"token");
      assert.equal(createHash("sha256").update(data.code_verifier).digest("base64url"),challenge);
    }
    return Response.json({user,expires_in:3600,token_type:"bearer",access_token:"fixture",refresh_token:"fixture"});
  };
  const login=client(db),reset=client(db);
  const post=async(c,path,body,status=200)=>{
    const r=await c.call("auth/"+path,"POST",body);
    assert.equal(r.status,status,JSON.stringify(r.data));
    return r.data;
  };
  for(const method of ["forgot","otp"]){
    assert.deepEqual(await post(reset,method,{email:"unknown@example.org"}),{accepted:true});
  }
  assert.equal(deliveries,0);
  const localId=randomUUID();
  await db.rows("INSERT INTO users(id,email,password_hash) VALUES($1,$2,'old')",[localId,email]);
  await post(login,"login",{email,password},409);
  process.env.LOCAL_AUTH_MIGRATION_ID=localId;
  t.after(()=>delete process.env.LOCAL_AUTH_MIGRATION_ID);
  await post(reset,"forgot",{email});
  assert.equal(deliveries,1);
  const google=await post(login,"oauth",{provider:"google"});
  challenge=new URL(google.url).searchParams.get("code_challenge");
  await post(login,"callback",{code:"google-code"});
  assert.deepEqual(await db.rows("SELECT id,auth_subject FROM users WHERE email=$1",[email]),[{id:localId,auth_subject:user.id}]);
  assert.equal((await login.call("workspace")).status,200);
  await post(login,"login",{email,password:"incorrect"},401);
  await post(login,"login",{email:email.toUpperCase(),password,remember:true});
  assert.equal((await login.call("workspace")).status,200);
  await post(login,"otp",{email});
  await post(login,"verify",{email,token:"999999"},401);
  await post(login,"verify",{email:" Candidate@Example.org ",token:"012 345"});
  assert.equal((await login.call("workspace")).status,200);
  await post(reset,"forgot",{email});
  assert.equal(deliveries,3);
  await post(reset,"reset",{email,token:"012345",password},401);
  assert.equal(updates,0);
  await post(reset,"reset",{email,token:"0012-3456",password});
  assert.equal(updates,1);
  assert.equal((await login.call("workspace")).status,401);
  await post(reset,"forgot",{email});
  const code="example-code";
  await post(client(db),"callback",{code},401);
  assert.deepEqual(await post(reset,"callback",{code}),{reset:true});
  assert.equal((await reset.call("workspace")).status,401);
  await post(reset,"reset-link",{code,password});
  assert.equal(updates,2);
  await post(reset,"reset-link",{code,password},401);
  await post(login,"otp",{email});
  await post(login,"reset-link",{code,password},401);
  await post(login,"callback",{code});
  assert.equal((await login.call("workspace")).status,200);
});
