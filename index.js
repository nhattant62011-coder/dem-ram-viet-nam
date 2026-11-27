
const json = (data,status=200,headers={}) =>
  new Response(JSON.stringify(data),{
    status,
    headers:{"Content-Type":"application/json",...headers}
  });

const encoder=new TextEncoder();

function randomId(){
  return crypto.randomUUID();
}

function cookieValue(request,name){
  const cookies=request.headers.get("Cookie")||"";
  const part=cookies.split(";").map(x=>x.trim()).find(x=>x.startsWith(name+"="));
  return part?decodeURIComponent(part.slice(name.length+1)):null;
}

async function hashPassword(password,salt){
  const key=await crypto.subtle.importKey(
    "raw",encoder.encode(password),"PBKDF2",false,["deriveBits"]
  );
  const bits=await crypto.subtle.deriveBits({
    name:"PBKDF2",salt:encoder.encode(salt),
    iterations:310000,hash:"SHA-256"
  },key,256);
  return btoa(String.fromCharCode(...new Uint8Array(bits)));
}

async function createSession(userId,env){
  const token=randomId()+randomId();
  const tokenHash=await hashPassword(token,env.SESSION_PEPPER);
  const expires=Math.floor(Date.now()/1000)+60*60*24*7;
  await env.DB.prepare(
    "INSERT INTO sessions(id,user_id,expires_at) VALUES(?,?,?)"
  ).bind(tokenHash,userId,expires).run();
  return token;
}

async function getUser(request,env){
  const token=cookieValue(request,"dr_session");
  if(!token)return null;
  const tokenHash=await hashPassword(token,env.SESSION_PEPPER);
  const row=await env.DB.prepare(`
    SELECT users.id,users.name,users.email
    FROM sessions JOIN users ON sessions.user_id=users.id
    WHERE sessions.id=? AND sessions.expires_at>?
  `).bind(tokenHash,Math.floor(Date.now()/1000)).first();
  return row||null;
}

function cookie(token){
  return `dr_session=${encodeURIComponent(token)}; HttpOnly; Secure; SameSite=None; Path=/; Max-Age=604800`;
}
function clearCookie(){
  return "dr_session=; HttpOnly; Secure; SameSite=None; Path=/; Max-Age=0";
}

async function body(request){
  try{return await request.json();}catch{return {};}
}

export default {
 async fetch(request,env){
  const url=new URL(request.url);
  const origin=request.headers.get("Origin")||"";
  const allowed=(env.ALLOWED_ORIGIN||"").split(",").map(x=>x.trim()).filter(Boolean);

  if(request.method==="OPTIONS"){
    if(!allowed.includes(origin))return new Response(null,{status:403});
    return new Response(null,{headers:{
      "Access-Control-Allow-Origin":origin,
      "Access-Control-Allow-Credentials":"true",
      "Access-Control-Allow-Methods":"GET,POST,OPTIONS",
      "Access-Control-Allow-Headers":"Content-Type",
      "Vary":"Origin"
    }});
  }

  const cors=allowed.includes(origin)?{
    "Access-Control-Allow-Origin":origin,
    "Access-Control-Allow-Credentials":"true",
    "Vary":"Origin"
  }:{};

  if(origin&&!allowed.includes(origin))return json({error:"Nguồn truy cập không được phép."},403);

  const reply=(data,status=200,headers={})=>json(data,status,{...cors,...headers});
  const path=url.pathname;
  const method=request.method;

  try{
    if(path==="/api/health"&&method==="GET")
      return reply({ok:true,service:"Dem Ram Viet Nam API"});

    if(path==="/api/register"&&method==="POST"){
      const data=await body(request);
      const name=String(data.name||"").trim();
      const email=String(data.email||"").trim().toLowerCase();
      const password=String(data.password||"");

      if(name.length<2||name.length>40)
        return reply({error:"Tên hiển thị cần từ 2 đến 40 ký tự."},400);
      if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>190)
        return reply({error:"Email không hợp lệ."},400);
      if(password.length<8||password.length>128)
        return reply({error:"Mật khẩu cần từ 8 đến 128 ký tự."},400);

      const exists=await env.DB.prepare("SELECT id FROM users WHERE email=?").bind(email).first();
      if(exists)return reply({error:"Email này đã được đăng ký."},409);

      const id=randomId();
      const salt=randomId();
      const passwordHash=salt+":"+await hashPassword(password,salt);

      await env.DB.prepare(
        "INSERT INTO users(id,name,email,password_hash) VALUES(?,?,?,?)"
      ).bind(id,name,email,passwordHash).run();

      const token=await createSession(id,env);
      return reply({user:{id,name,email}},201,{"Set-Cookie":cookie(token)});
    }

    if(path==="/api/login"&&method==="POST"){
      const data=await body(request);
      const email=String(data.email||"").trim().toLowerCase();
      const password=String(data.password||"");
      const user=await env.DB.prepare(
        "SELECT id,name,email,password_hash FROM users WHERE email=?"
      ).bind(email).first();

      if(!user)return reply({error:"Email hoặc mật khẩu không đúng."},401);
      const [salt,stored]=user.password_hash.split(":");
      const calculated=await hashPassword(password,salt);
      if(calculated!==stored)return reply({error:"Email hoặc mật khẩu không đúng."},401);

      const token=await createSession(user.id,env);
      return reply({user:{id:user.id,name:user.name,email:user.email}},200,
        {"Set-Cookie":cookie(token)});
    }

    if(path==="/api/logout"&&method==="POST"){
      const token=cookieValue(request,"dr_session");
      if(token){
        const tokenHash=await hashPassword(token,env.SESSION_PEPPER);
        await env.DB.prepare("DELETE FROM sessions WHERE id=?").bind(tokenHash).run();
      }
      return reply({ok:true},200,{"Set-Cookie":clearCookie()});
    }

    if(path==="/api/me"&&method==="GET"){
      const user=await getUser(request,env);
      if(!user)return reply({error:"Chưa đăng nhập."},401);
      return reply({user});
    }

    const user=await getUser(request,env);
    if(!user)return reply({error:"Em cần đăng nhập để sử dụng chức năng này."},401);

    if(path==="/api/artworks"&&method==="POST"){
      const data=await body(request);
      const name=String(data.name||"").trim();
      const description=String(data.description||"").trim();
      const shape=String(data.shape||"");
      const color=String(data.color||"");
      const scene=String(data.scene||"");

      const shapes=["Ngôi sao","Hình tròn","Con cá","Con bướm","Thỏ","Khối lập phương"];
      const colors=["Vàng","Đỏ","Xanh","Tím","Hồng"];
      const scenes=["Phố cổ Hội An","Dòng sông đêm","Ngôi nhà thân thương","Sân trường"];

      if(!name||name.length>60||description.length>200||
        !shapes.includes(shape)||!colors.includes(color)||!scenes.includes(scene))
        return reply({error:"Thông tin tác phẩm không hợp lệ."},400);

      const id=randomId();
      await env.DB.prepare(`
        INSERT INTO artworks(id,user_id,name,description,shape,color,scene)
        VALUES(?,?,?,?,?,?,?)
      `).bind(id,user.id,name,description,shape,color,scene).run();
      return reply({ok:true,id},201);
    }

    if(path==="/api/artworks"&&method==="GET"){
      const result=await env.DB.prepare(`
        SELECT a.id,a.name,a.description,a.shape,a.color,a.scene,a.user_id,
          u.name AS author,COUNT(v.id) AS votes
        FROM artworks a JOIN users u ON u.id=a.user_id
        LEFT JOIN votes v ON v.artwork_id=a.id
        GROUP BY a.id ORDER BY a.created_at DESC LIMIT 100
      `).all();
      return reply({artworks:result.results});
    }

    if(path==="/api/votes"&&method==="POST"){
      const data=await body(request);
      const artworkId=String(data.artworkId||"");
      const artwork=await env.DB.prepare(
        "SELECT id,user_id FROM artworks WHERE id=?"
      ).bind(artworkId).first();

      if(!artwork)return reply({error:"Không tìm thấy tác phẩm."},404);
      if(artwork.user_id===user.id)
        return reply({error:"Em không thể tự bình chọn tác phẩm của mình."},403);

      try{
        await env.DB.prepare(
          "INSERT INTO votes(id,artwork_id,user_id) VALUES(?,?,?)"
        ).bind(randomId(),artworkId,user.id).run();
      }catch{
        return reply({error:"Em đã bình chọn tác phẩm này rồi."},409);
      }
      return reply({ok:true});
    }

    if(path==="/api/memories"&&method==="POST"){
      const data=await body(request);
      const content=String(data.content||"").trim();
      if(!content||content.length>500)
        return reply({error:"Kỷ niệm cần từ 1 đến 500 ký tự."},400);
      await env.DB.prepare(
        "INSERT INTO memories(id,user_id,content) VALUES(?,?,?)"
      ).bind(randomId(),user.id,content).run();
      return reply({ok:true},201);
    }

    if(path==="/api/memories"&&method==="GET"){
      const result=await env.DB.prepare(`
        SELECT m.id,m.content,m.created_at,u.name AS author
        FROM memories m JOIN users u ON u.id=m.user_id
        ORDER BY m.created_at DESC LIMIT 100
      `).all();
      return reply({memories:result.results});
    }

    return reply({error:"Không tìm thấy đường dẫn API."},404);
  }catch(error){
    console.error(error);
    return reply({error:"Máy chủ gặp lỗi. Vui lòng thử lại."},500);
  }
 }
};
