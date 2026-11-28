// CMS upload recovery bookkeeping. Authorization and upload validation are enforced by the server.
// Persists client-known IDs before POST; does not retry uploads or delete anything.
const ID=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const USER=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const MIME=new Set(['image/png','image/jpeg','image/webp']);
export function createUploadClient({endpoint,userId,storage,headers,fetchImpl=fetch,newId=()=>crypto.randomUUID(),clock=()=>Date.now()}) {
 if(!USER.test(userId)||typeof endpoint!=='string'||typeof headers!=='function')throw Error('Invalid configuration');
 const prefix=`newsroom:upload-id:${userId}:`;
 // Each attempt has its own key so another tab cannot overwrite the list.
 function list(){try{const a=[];for(let i=0;i<storage.length;i++){const k=storage.key(i);if(!k?.startsWith(prefix))continue;const id=k.slice(prefix.length);const raw=storage.getItem(k);let v;try{v=JSON.parse(raw)}catch{throw Error('invalid')};if(!ID.test(id)||!v||v.id!==id||!Number.isSafeInteger(v.started))throw Error('invalid');a.push(v)}return a}catch{throw Error('Upload recovery data unavailable or invalid')}}
 function store(v){try{const k=prefix+v.id,s=JSON.stringify(v);if(storage.getItem(k)!==null)throw Error();storage.setItem(k,s);if(storage.getItem(k)!==s)throw Error()}catch{throw Error('Upload recovery storage unavailable')}}
 function remove(id){try{storage.removeItem(prefix+id)}catch{throw Error('Upload recovery storage unavailable')}}
 function validateResult(r,id){return r&&Number.isSafeInteger(r.id)&&r.id>0&&r.image_id===id&&r.url===`${endpoint}?id=${id}`&&typeof r.file_name==='string'&&MIME.has(r.content_type)&&Number.isSafeInteger(r.size)&&r.size>0&&r.size<=6*1024*1024&&r.kind==='image';}
 return {
  pending:list,
  // Caller must only acknowledge after it has handled a status result. This is
  // local bookkeeping, not cancellation and not object or record deletion.
  acknowledge(id){if(!ID.test(id))throw Error('Invalid ID');remove(id);},
  async upload(file){
   if(!(file instanceof Blob)||file.size<1||file.size>6*1024*1024)throw Error('Invalid image');
   const auth=await headers(), id=newId(), started=clock(), previous=list();
   if(!ID.test(id)||!Number.isSafeInteger(started)||previous.some(x=>x.id===id))throw Error('Invalid upload ID');
   if(previous.length>=20)throw Error('Review previous upload attempts before uploading more');
   // Fail closed if we cannot retain the ID; no request has been made yet.
   store({id,started});
   const form=new FormData();form.append('upload_id',id);form.append('file',file);
   try{
    const response=await fetchImpl(endpoint,{method:'POST',headers:auth,body:form,cache:'no-store',redirect:'error'});
    const result=await response.json().catch(()=>null);
    if(response.ok&&validateResult(result,id))return {id,state:'registered',result};
    return {id,state:'uncertain'};
   }catch{return {id,state:'uncertain'}}
  },
  async status(id){
   if(!ID.test(id)||!list().some(x=>x.id===id))throw Error('Unknown upload ID');
   const response=await fetchImpl(`${endpoint}?upload_status=${id}`,{method:'GET',headers:await headers(),cache:'no-store',redirect:'error'});
   // 404 is intentionally unknown, not proof an in-flight reservation cannot commit.
   if(response.status===404)return {id,state:'unknown'};
   if(!response.ok)throw Error('Upload status unavailable');
   const v=await response.json();if(v?.upload_id!==id)throw Error('Invalid upload status');
   if(v.state==='registered'&&validateResult(v.result,id))return {id,state:'registered',result:v.result};
   if(v.state==='pending'||v.state==='expired')return {id,state:v.state};
   throw Error('Invalid upload status');
  }
 };
}
