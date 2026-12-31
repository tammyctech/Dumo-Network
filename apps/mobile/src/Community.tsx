import React, { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, TextInput, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Feather } from "@expo/vector-icons";
import { AppIcon } from "./ui";
import { Button, Card, Input, Notice, Screen, T, theme } from "./ui";

type Unit={id:number;code:string;name:string;lga:string;ward:string};
type Post={id:number;scope:string;display_name:string;body:string;created_at:string;comment_count:number};
const KEY="polleye.community.polling-unit.v1";
const DEVICE_KEY="polleye.community.device-id.v1";
const scopes=[{key:"everyone",label:"Everyone",hint:"Open discussions across PollEye"},{key:"lga",label:"My LGA",hint:"People using a polling unit in your LGA"},{key:"ward",label:"My Ward",hint:"People using a polling unit in your ward"},{key:"unit",label:"My Unit",hint:"People using your selected polling unit"}];
const makeId=()=> "guest-"+Date.now().toString(36)+"-"+Math.random().toString(36).slice(2,12);
export default function Community({api,dark}:{api:string;dark:boolean}){
 const t=theme(dark);const [units,setUnits]=useState<Unit[]>([]);const [selected,setSelected]=useState<Unit|null>(null);const [scope,setScope]=useState("everyone");const [posts,setPosts]=useState<Post[]>([]);const [search,setSearch]=useState("");const [draft,setDraft]=useState("");const [alias,setAlias]=useState("");const [device,setDevice]=useState("");const [loading,setLoading]=useState(true);const [busy,setBusy]=useState(false);const [error,setError]=useState("");const [showPicker,setShowPicker]=useState(false);
 useEffect(()=>{let alive=true;(async()=>{try{const [saved,id]=await Promise.all([AsyncStorage.getItem(KEY),AsyncStorage.getItem(DEVICE_KEY)]);const guest=id||makeId();if(!id)await AsyncStorage.setItem(DEVICE_KEY,guest);if(alive)setDevice(guest);if(saved){const u=JSON.parse(saved) as Unit;if(alive){setSelected(u);setShowPicker(false);}}else if(alive){setShowPicker(true);}const r=await fetch(api+"/api/public-result-reports/options");if(!r.ok)throw new Error("Polling-unit list unavailable.");const d=await r.json();if(alive)setUnits(d.polling_units||[]);}catch(e){if(alive)setError(e instanceof Error?e.message:"Could not load Community.");}finally{if(alive)setLoading(false);}})();return()=>{alive=false}},[api]);
 const matches=useMemo(()=>search.trim()?units.filter(u=>[u.name,u.code,u.lga,u.ward].join(" ").toLowerCase().includes(search.toLowerCase())).slice(0,30):[],[units,search]);
 const load=async()=>{if(scope!=="everyone"&&!selected)return;setLoading(true);setError("");try{const params=new URLSearchParams({scope,...(selected?{polling_unit_id:String(selected.id)}:{})});const r=await fetch(api+"/api/community/posts?"+params.toString());if(!r.ok)throw new Error("Community is temporarily unavailable.");const d=await r.json();setPosts(d.posts||[]);}catch(e){setError(e instanceof Error?e.message:"Could not load discussions.");}finally{setLoading(false);}};
 useEffect(()=>{void load()},[scope,selected?.id]);
 const choose=async(u:Unit)=>{setSelected(u);setShowPicker(false);setSearch("");await AsyncStorage.setItem(KEY,JSON.stringify(u));};
 const submit=async()=>{if(!draft.trim()||busy)return;if(scope!=="everyone"&&!selected){setShowPicker(true);return;}setBusy(true);setError("");try{const r=await fetch(api+"/api/community/posts",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({scope,polling_unit_id:selected?.id??null,device_id:device,display_name:alias.trim()||"PollEye Guest",body:draft.trim()})});if(!r.ok){const d=await r.json().catch(()=>({}));throw new Error(d.detail||"Your post could not be published.");}setDraft("");await load();}catch(e){setError(e instanceof Error?e.message:"Could not publish post.");}finally{setBusy(false);}};
 return <Screen t={t}>
  <T t={t} size={11} bold color={t.green}>POllEYE COMMUNITY</T><T t={t} size={28} bold>Community</T><T t={t} muted>Discuss local issues and share useful information with other app users. You can participate without signing in.</T>
  <Card t={t}><View style={{flexDirection:"row",alignItems:"center",gap:10}}><AppIcon name="map-pin" size={20} color={t.green}/><View style={{flex:1}}><T t={t} bold>{selected?selected.name:"Choose your polling unit"}</T><T t={t} size={12} muted>{selected?selected.ward+" · "+selected.lga:"Select once to unlock your local spaces."}</T></View><Pressable onPress={()=>setShowPicker(v=>!v)}><T t={t} color={t.green} bold>{selected?"Change":"Choose"}</T></Pressable></View>
  {showPicker&&<><Input t={t} value={search} onChangeText={setSearch} placeholder="Search unit, ward or LGA"/><View style={{maxHeight:220}}>{matches.map(u=><Pressable key={u.id} onPress={()=>void choose(u)} style={{paddingVertical:10,borderBottomWidth:1,borderColor:t.border}}><T t={t} bold>{u.name}</T><T t={t} size={11} muted>{u.code} · {u.ward} · {u.lga}</T></Pressable>)}</View>{!search.trim()&&<T t={t} size={12} muted>Enter a polling-unit name, code, ward or LGA to search.</T>}</>}
  </Card>
  {selected&&<>
  <View style={{flexDirection:"row",flexWrap:"wrap",gap:7}}>{scopes.map(s=><Pressable key={s.key} onPress={()=>setScope(s.key)} style={{paddingHorizontal:13,paddingVertical:10,borderRadius:20,backgroundColor:scope===s.key?t.green:t.card,borderWidth:1,borderColor:scope===s.key?t.green:t.border}}><T t={t} size={12} bold color={scope===s.key?"#fff":t.text}>{s.label}</T></Pressable>)}</View>
  <T t={t} size={12} muted>{scopes.find(s=>s.key===scope)?.hint}</T>
  <Card t={t}><T t={t} bold>Start a discussion</T><Input t={t} value={alias} onChangeText={setAlias} placeholder="Display name (optional)"/><TextInput value={draft} onChangeText={setDraft} placeholder="Share a question or useful update…" placeholderTextColor={t.muted} multiline maxLength={2000} style={{minHeight:95,textAlignVertical:"top",padding:13,borderRadius:12,borderWidth:1,borderColor:t.border,color:t.text,marginTop:10}}/><T t={t} size={11} muted>{draft.length}/2000 · Keep posts respectful. Do not share private personal information.</T><Button t={t} title="Publish post" busy={busy} onPress={()=>void submit()}/></Card>
  {error?<Notice t={t} tone="error">{error}</Notice>:null}
  {loading?<ActivityIndicator color={t.green}/>:posts.length?posts.map(p=><Card t={t} key={p.id}><View style={{flexDirection:"row",justifyContent:"space-between",gap:8}}><T t={t} bold>{p.display_name}</T><T t={t} size={10} muted>{new Date(p.created_at).toLocaleString()}</T></View><T t={t}>{p.body}</T><T t={t} size={11} muted>{p.comment_count} comments</T></Card>):<Card t={t}><T t={t} bold>No discussions yet</T><T t={t} size={12} muted>Be the first to start a useful conversation in this space.</T></Card>}
  <Notice t={t} tone="warn">Local spaces are based on the polling unit selected on this device. Because selection is not identity verification, it cannot prove where someone lives or prevent a person from choosing another unit. Posts are public to app users in the selected space.</Notice>
  </>}
 </Screen>;
}
