
// Đổi URL này thành địa chỉ Cloudflare Worker sau khi triển khai.
const API = "https://YOUR-WORKER-NAME.YOUR-SUBDOMAIN.workers.dev";

const $ = (id) => document.getElementById(id);
let authMode = "login";
let currentUser = null;
let selectedFilter = "all";
let lastPreview = null;

const lanterns = [
  ["🌟","Đèn ông sao","Biểu tượng quen thuộc của đêm Trung Thu."],
  ["🏮","Đèn lồng đỏ","Sắc đỏ rực rỡ trong đêm hội."],
  ["🐟","Đèn cá chép","Hình ảnh cá chép gắn với nét đẹp dân gian."],
  ["🦋","Đèn bươm bướm","Nhẹ nhàng và đầy màu sắc."],
  ["🐰","Đèn thỏ","Gợi nhắc câu chuyện cung trăng."],
  ["🌙","Đèn mặt trăng","Ánh trăng sáng giữa trời thu."],
  ["✨","Đèn ngôi sao","Lấp lánh trong đêm rằm."]
];

const demoGallery = [
  {id:"demo1",name:"Ánh trăng tuổi thơ",type:"ai",emoji:"🌕",votes:0},
  {id:"demo2",name:"Sắc màu đêm hội",type:"ai",emoji:"🏮",votes:0},
  {id:"demo3",name:"Vầng trăng quê em",type:"class",emoji:"🌟",votes:0}
];

function toast(message){
  $("toast").textContent = message;
  $("toast").classList.add("show");
  setTimeout(()=>$("toast").classList.remove("show"),2600);
}

function escapeHTML(value){
  return String(value).replace(/[&<>"']/g, c => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  })[c]);
}

function renderLanterns(){
  $("lanternGrid").innerHTML = lanterns.map(item=>`
    <article class="card">
      <div class="lantern-art">${item[0]}</div>
      <h3>${item[1]}</h3>
      <p>${item[2]}</p>
    </article>`).join("");
}

function renderGallery(items=demoGallery){
  const filtered = items.filter(item=>selectedFilter==="all"||item.type===selectedFilter);
  $("galleryGrid").innerHTML = filtered.map(item=>`
    <article class="card">
      <div class="lantern-art">${item.emoji || "🏮"}</div>
      <h3>${escapeHTML(item.name)}</h3>
      <p>${item.type==="ai"?"Tác phẩm AI":"Sản phẩm lớp"}</p>
      <button class="btn btn-outline vote-btn" data-vote="${escapeHTML(item.id)}">
        ♡ Bình chọn (${Number(item.votes)||0})
      </button>
    </article>`).join("");
  $("topThree").innerHTML = `<h3>🏆 Bảng xếp hạng</h3><p style="text-align:center;color:#b8ae9c">Bảng xếp hạng thật sẽ hiển thị khi có dữ liệu tác phẩm và bình chọn trên máy chủ.</p>`;
}

async function api(path, options={}){
  const response = await fetch(API+path,{
    ...options,
    credentials:"include",
    headers:{"Content-Type":"application/json",...(options.headers||{})}
  });
  const data = await response.json().catch(()=>({error:"Máy chủ trả về dữ liệu không hợp lệ."}));
  if(!response.ok) throw new Error(data.error || "Có lỗi xảy ra.");
  return data;
}

function openAuth(mode){
  authMode=mode;
  $("authModal").classList.remove("hidden");
  $("authTitle").textContent=mode==="login"?"Đăng nhập":"Tạo tài khoản";
  $("authSubtitle").textContent=mode==="login"?"Chào mừng em trở lại đêm hội.":"Tham gia hành trình khám phá đêm rằm.";
  $("nameField").classList.toggle("hidden",mode==="login");
  $("confirmField").classList.toggle("hidden",mode==="login");
  $("password").autocomplete=mode==="login"?"current-password":"new-password";
  $("authSubmit").textContent=mode==="login"?"Đăng nhập":"Đăng ký tài khoản";
  $("switchAuth").innerHTML=mode==="login"
    ? 'Chưa có tài khoản? <a href="#" id="switchAuthLink">Đăng ký</a>'
    : 'Đã có tài khoản? <a href="#" id="switchAuthLink">Đăng nhập</a>';
  $("authMessage").textContent="";
  $("authForm").reset();
}

function closeAuth(){$("authModal").classList.add("hidden");}

async function refreshUser(){
  try{
    const result=await api("/api/me");
    currentUser=result.user;
  }catch{
    currentUser=null;
  }
  updateAccountUI();
}

function updateAccountUI(){
  const logged=!!currentUser;
  $("loginOpen").classList.toggle("hidden",logged);
  $("registerOpen").classList.toggle("hidden",logged);
  $("logoutBtn").classList.toggle("hidden",!logged);
  $("userLabel").textContent=logged?`Xin chào, ${currentUser.name}`:"";
  $("profileName").textContent=logged?currentUser.name:"Khách tham quan";
  $("profileEmail").textContent=logged?currentUser.email:"Đăng nhập để xem hồ sơ.";
}

$("authForm").addEventListener("submit",async event=>{
  event.preventDefault();
  const email=$("email").value.trim();
  const password=$("password").value;
  const payload={email,password};

  if(authMode==="register"){
    payload.name=$("displayName").value.trim();
    if(!payload.name){$("authMessage").textContent="Em hãy nhập tên hiển thị.";return;}
    if(password!==$("confirmPassword").value){$("authMessage").textContent="Mật khẩu xác nhận chưa khớp.";return;}
  }

  $("authSubmit").disabled=true;
  $("authMessage").textContent="Đang xử lý...";
  try{
    const result=await api(authMode==="login"?"/api/login":"/api/register",{
      method:"POST",body:JSON.stringify(payload)
    });
    currentUser=result.user;
    closeAuth();
    updateAccountUI();
    toast(authMode==="login"?"Đăng nhập thành công!":"Tạo tài khoản thành công!");
    await loadMemories();
  }catch(error){
    $("authMessage").textContent=error.message;
  }finally{
    $("authSubmit").disabled=false;
  }
});

$("logoutBtn").addEventListener("click",async()=>{
  try{await api("/api/logout",{method:"POST"});}catch{}
  currentUser=null;
  updateAccountUI();
  toast("Em đã đăng xuất.");
});

$("loginOpen").onclick=()=>openAuth("login");
$("registerOpen").onclick=()=>openAuth("register");
$("modalClose").onclick=closeAuth;
$("authModal").addEventListener("click",e=>{
  if(e.target===$("authModal"))closeAuth();
});
$("switchAuth").addEventListener("click",e=>{
  if(e.target.id==="switchAuthLink"){
    e.preventDefault();openAuth(authMode==="login"?"register":"login");
  }
});

$("artForm").addEventListener("submit",event=>{
  event.preventDefault();
  const icons={"Ngôi sao":"🌟","Hình tròn":"🏮","Con cá":"🐟","Con bướm":"🦋","Thỏ":"🐰","Khối lập phương":"🎁"};
  const data={
    name:$("artName").value.trim(),
    description:$("artDescription").value.trim(),
    shape:$("artShape").value,
    color:$("artColor").value,
    scene:$("artScene").value
  };
  lastPreview=data;
  $("previewEmoji").textContent=icons[data.shape];
  $("previewName").textContent=data.name;
  $("previewInfo").textContent=`${data.shape} màu ${data.color} – ${data.scene}. ${data.description}`;
  toast("Đã tạo bản xem trước ý tưởng.");
});

$("saveArtBtn").addEventListener("click",async()=>{
  if(!currentUser){openAuth("login");toast("Đăng nhập để lưu tác phẩm.");return;}
  if(!lastPreview){toast("Em hãy tạo bản xem trước trước nhé.");return;}
  try{
    await api("/api/artworks",{method:"POST",body:JSON.stringify(lastPreview)});
    toast("Đã lưu tác phẩm vào tài khoản!");
    $("artCount").textContent=Number($("artCount").textContent)+1;
  }catch(error){toast(error.message);}
});

$("galleryGrid").addEventListener("click",async event=>{
  const button=event.target.closest("[data-vote]");
  if(!button)return;
  if(!currentUser){openAuth("login");toast("Đăng nhập để bình chọn.");return;}
  try{
    await api("/api/votes",{method:"POST",body:JSON.stringify({artworkId:button.dataset.vote})});
    toast("Bình chọn đã được ghi nhận.");
    loadGallery();
  }catch(error){toast(error.message);}
});

async function loadGallery(){
  try{
    const result=await api("/api/artworks");
    const serverItems=result.artworks.map(item=>({
      ...item,emoji:"🏮",type:"ai"
    }));
    renderGallery(serverItems);
  }catch{
    renderGallery(demoGallery);
  }
}

$("filter-row");
document.querySelectorAll(".filter").forEach(button=>{
  button.addEventListener("click",()=>{
    document.querySelectorAll(".filter").forEach(x=>x.classList.remove("active"));
    button.classList.add("active");
    selectedFilter=button.dataset.filter;
    loadGallery();
  });
});

$("memoryForm").addEventListener("submit",async event=>{
  event.preventDefault();
  if(!currentUser){openAuth("login");toast("Đăng nhập để chia sẻ kỷ niệm.");return;}
  const content=$("memoryText").value.trim();
  if(!content)return;
  try{
    await api("/api/memories",{method:"POST",body:JSON.stringify({content})});
    $("memoryText").value="";
    toast("Kỷ niệm đã được lưu.");
    loadMemories();
  }catch(error){toast(error.message);}
});

async function loadMemories(){
  try{
    const result=await api("/api/memories");
    $("memoryGrid").innerHTML=result.memories.map(item=>`
      <article class="memory-note">${escapeHTML(item.content)}
      <small>${escapeHTML(item.author)} · Kỷ niệm đêm rằm</small></article>`).join("");
    $("memoryCount").textContent=result.memories.length;
  }catch{
    $("memoryGrid").innerHTML='<p style="color:#b8ae9c">Đăng nhập để xem và chia sẻ kỷ niệm.</p>';
  }
}

function makeStars(){
  for(let i=0;i<75;i++){
    const star=document.createElement("span");
    star.className="star";star.textContent="✦";
    star.style.left=Math.random()*100+"%";
    star.style.top=Math.random()*100+"%";
    star.style.fontSize=(5+Math.random()*9)+"px";
    star.style.animationDelay=(Math.random()*3)+"s";
    $("stars").appendChild(star);
  }
}

let musicOn=false;
$("musicBtn").addEventListener("click",()=>{
  const audio=$("backgroundMusic");
  if(!audio.src){
    toast("Chưa có tệp nhạc. Thêm file nhạc hợp lệ vào thư mục assets rồi cấu hình đường dẫn.");
    return;
  }
  if(musicOn){audio.pause();$("musicBtn").textContent="Bật nhạc";}
  else{audio.play().catch(()=>toast("Trình duyệt chưa cho phép phát nhạc."));$("musicBtn").textContent="Tắt nhạc";}
  musicOn=!musicOn;
});
$("volume").addEventListener("input",e=>{
  $("backgroundMusic").volume=Number(e.target.value)/100;
});

renderLanterns();
renderGallery();
makeStars();
refreshUser();
loadGallery();
loadMemories();
