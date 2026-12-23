import { createClient } from "npm:@supabase/supabase-js@2.57.4";

// Only a valid, unexpired enrollment code can authorize creation.
// Auth enforces unique addresses. Existing accounts are never overwritten.
Deno.serve(async req => {
  const headers = {
    "Access-Control-Allow-Origin": "https://tutkuayavefe.github.io",
    "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Cache-Control":"no-store"
  };
  if (req.method === "OPTIONS") return new Response("ok", {headers});
  const deny = () => Response.json({ok:false}, {headers,status:403});
  if (req.method !== "POST" || Number(req.headers.get("content-length")) > 4096) return deny();
  try {
    const {email,code,password} = await req.json();
    if (typeof email !== "string" || email.length>254 ||
        typeof code !== "string" || !/^[0-9a-f]{32}$/.test(code) ||
        typeof password !== "string" || password.length<12 ||
        new TextEncoder().encode(password).length>72) return deny();
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      {auth:{persistSession:false,autoRefreshToken:false}});
    const address=email.toLowerCase().trim();
    const {data,error} = await admin.rpc("check_activation",{address,activation:code});
    if (error || data !== true) return deny();
    const created = await admin.auth.admin.createUser({email:address,password,email_confirm:true,app_metadata:{mealio_enrolled:'yes'}});
    if (created.error) return deny();
    return Response.json({ok:true},{headers});
  } catch { return deny(); }
});
