import React, { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, TextInput, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Feather } from "@expo/vector-icons";
import { Button, Card, Input, Notice, Screen, T, theme } from "./ui";

type Unit={id:number;code:string;name:string;lga:string;ward:string};
type Post={id:number;scope:string;display_name:string;body:string;created_at:string;comment_count:number};
const KEY="polleye.community.polling-unit.v1";
const DEVICE_KEY="polleye.community.device-id.v1";
const rooms=[
 {key:"everyone",title:"Everyone",subtitle:"Open discussions across PollEye",icon:"globe",color:"#287B62"},
 {key:"lga",title:"My LGA",subtitle:"Updates from your local government",icon:"map",color:"#3976A8"},
 {key:"ward",title:"My Ward",subtitle:"Conversations in your ward",icon:"users",color:"#8A6AAE"},
 {key:"unit",title:"My Unit",subtitle:"Your selected polling-unit space",icon:"map-pin",color:"#B47B38"}
] as const;
const makeId=()=> "guest-"+Date.now().toString(36)+"-"+Math.random().toString(36).slice(2,12);
export default function Community({api,dark}:{api:string;dark:boolean}){
 const t=theme(dark);
 const [units,setUnits]=useState<Unit[]>([]);
 const [selected,setSelected]=useState<Unit|null>(null);
 const [scope,setScope]=useState<string|null>(null);
 const [posts,setPosts]=useState<Post[]>([]);
 const [search,setSearch]=useState("");
 const [draft,setDraft]=useState("");
 const [alias,setAlias]=useState("");
 const [device,setDevice]=useState("");
 const [loading,setLoading]=useState(true);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const [showPicker,setShowPicker]=useState(false);
 const matches=useMemo(()=>search.trim()?units.filter(u=>[u.name,u.code,u.lga,u.ward].join(" ").toLowerCase().includes(search.toLowerCase())).slice(0,30):[],[units,search]);
 useEffect(()=>{let alive=true;(async()=>{try{const [saved,id]=await Promise.all([AsyncStorage.getItem(KEY),AsyncStorage.getItem(DEVICE_KEY)]);const guest=id||makeId();if(!id)await AsyncStorage.setItem(DEVICE_KEY,guest);if(alive)setDevice(guest);if(saved&&alive)setSelected(JSON.parse(saved) as Unit);const r=await fetch(api+"/api/public-result-reports/options");if(!r.ok)throw new Error("Polling-unit list unavailable.");const d=await r.json();if(alive)setUnits(d.polling_units||[]);}catch(e){if(alive)setError(e instanceof Error?e.message:"Could not load Community.");}finally{if(alive)setLoading(false);}})();return()=>{alive=false}},[api]);
 const load=async(nextScope=scope)=>{if(!nextScope)return;if(nextScope!=="everyone"&&!selected){setShowPicker(true);return;}setLoading(true);setError("");try{const params=new URLSearchParams({scope:nextScope,...(selected?{polling_unit_id:String(selected.id)}:{})});const r=await fetch(api+"/api/community/posts?"+params.toString());if(!r.ok)throw new Error("Community is temporarily unavailable.");const d=await r.json();setPosts(d.posts||[]);}catch(e){setError(e instanceof Error?e.message:"Could not load discussions.");}finally{setLoading(false);}};
 useEffect(()=>{if(scope)void load(scope)},[scope,selected?.id]);
 const choose=async(u:Unit)=>{setSelected(u);setShowPicker(false);setSearch("");await AsyncStorage.setItem(KEY,JSON.stringify(u));};
 const submit=async()=>{if(!draft.trim()||busy||!scope)return;if(scope!=="everyone"&&!selected){setShowPicker(true);return;}setBusy(true);setError("");try{const r=await fetch(api+"/api/community/posts",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({scope,polling_unit_id:selected?.id??null,device_id:device,display_name:alias.trim()||"PollEye Guest",body:draft.trim()})});if(!r.ok){const d=await r.json().catch(()=>({}));throw new Error(d.detail||"Your post could not be published.");}setDraft("");await load(scope);}catch(e){setError(e instanceof Error?e.message:"Could not publish post.");}finally{setBusy(false);}};
 const activeRoom=rooms.find(r=>r.key===scope);
 return <Screen t={t}>
  {!scope?<>
   <View style={{gap:5,marginBottom:8}}>
    <T t={t} size={11} bold color={t.green}>POLLEYE COMMUNITY</T>
    <T t={t} size={27} bold>Community</T>
    <T t={t} size={13} muted>Connect with other app users, exchange local information and discuss community issues respectfully.</T>
   </View>
   <Pressable onPress={()=>setShowPicker(v=>!v)} style={{backgroundColor:t.card,borderColor:t.border,borderWidth:1,borderRadius:17,padding:15,flexDirection:"row",alignItems:"center",gap:12}}>
    <View style={{width:42,height:42,borderRadius:14,backgroundColor:dark?"#173B30":"#E5F3EB",alignItems:"center",justifyContent:"center"}}><Feather name="map-pin" size={19} color={t.green}/></View>
    <View style={{flex:1,gap:3}}><T t={t} bold>{selected?selected.name:"Choose your polling unit"}</T><T t={t} size={11} muted>{selected?selected.ward+" · "+selected.lga:"Select a unit to open your local spaces."}</T></View>
    <Feather name={showPicker?"chevron-up":"chevron-right"} size={19} color={t.green}/>
   </Pressable>
   {showPicker&&<Card t={t}><T t={t} bold>Find your polling unit</T><Input t={t} value={search} onChangeText={setSearch} placeholder="Search unit, code, ward or LGA"/><ScrollView style={{maxHeight:230}} keyboardShouldPersistTaps="handled">{matches.map(u=><Pressable key={u.id} onPress={()=>void choose(u)} style={{paddingVertical:11,borderBottomWidth:1,borderColor:t.border,gap:3}}><T t={t} bold>{u.name}</T><T t={t} size={11} muted>{u.code} · {u.ward} · {u.lga}</T></Pressable>)}</ScrollView>{!search.trim()&&<T t={t} size={11} muted>Type to search the polling-unit list.</T>}</Card>}
   <View style={{marginTop:18,marginBottom:5}}><T t={t} size={16} bold>Community spaces</T><T t={t} size={12} muted>Choose a space to view and share posts.</T></View>
   {rooms.map((room,index)=><Pressable key={room.key} onPress={()=>setScope(room.key)} style={{backgroundColor:t.card,borderColor:t.border,borderWidth:1,borderRadius:17,padding:14,marginBottom:10,flexDirection:"row",alignItems:"center",gap:13}}>
    <View style={{width:47,height:47,borderRadius:15,backgroundColor:dark?"#20352D":"#EAF4EE",alignItems:"center",justifyContent:"center"}}><Feather name={room.icon as any} size={21} color={room.color}/></View>
    <View style={{flex:1,gap:4}}><T t={t} bold size={14}>{room.title}</T><T t={t} muted size={11}>{room.subtitle}</T></View>
    <View style={{width:31,height:31,borderRadius:11,backgroundColor:dark?"#24372F":"#F1F6F2",alignItems:"center",justifyContent:"center"}}><Feather name="chevron-right" size={18} color={t.green}/></View>
   </Pressable>)}
   <Notice t={t} tone="warn">Community spaces are based on the polling unit selected on this device. Selection is not identity verification. Keep discussions respectful and do not share private personal information.</Notice>
  </>:<>
   <View style={{flexDirection:"row",alignItems:"center",gap:10,marginBottom:10}}>
    <Pressable onPress={()=>{setScope(null);setError("");}} style={{width:40,height:40,borderRadius:13,backgroundColor:t.green,alignItems:"center",justifyContent:"center"}}><Feather name="arrow-left" size={20} color="#fff"/></Pressable>
    <View style={{flex:1,gap:2}}><T t={t} size={20} bold>{activeRoom?.title||"Community"}</T><T t={t} size={11} muted>{activeRoom?.subtitle}</T></View>
    <Pressable onPress={()=>void load(scope)} style={{width:38,height:38,borderRadius:12,backgroundColor:t.card,alignItems:"center",justifyContent:"center"}}><Feather name="refresh-cw" size={16} color={t.green}/></Pressable>
   </View>
   {selected&&<View style={{backgroundColor:dark?"#18352A":"#EAF5EE",borderRadius:13,padding:11,flexDirection:"row",alignItems:"center",gap:8,marginBottom:12}}><Feather name="map-pin" size={15} color={t.green}/><View style={{flex:1}}><T t={t} size={11} bold>{selected.name}</T><T t={t} size={10} muted>{selected.ward} · {selected.lga}</T></View><Pressable onPress={()=>setShowPicker(true)}><T t={t} size={11} bold color={t.green}>Change</T></Pressable></View>}
   {showPicker&&<Card t={t}><T t={t} bold>Choose polling unit</T><Input t={t} value={search} onChangeText={setSearch} placeholder="Search unit, code, ward or LGA"/><ScrollView style={{maxHeight:190}} keyboardShouldPersistTaps="handled">{matches.map(u=><Pressable key={u.id} onPress={()=>void choose(u)} style={{paddingVertical:10,borderBottomWidth:1,borderColor:t.border}}><T t={t} bold>{u.name}</T><T t={t} size={11} muted>{u.code} · {u.ward} · {u.lga}</T></Pressable>)}</ScrollView></Card>}
   <View style={{backgroundColor:dark?"#14251E":"#E8F3EC",borderRadius:14,padding:12,marginBottom:12}}><T t={t} size={11} color={t.green}>COMMUNITY GUIDELINE</T><T t={t} size={12} muted>Share helpful, factual information. Avoid personal data, harassment and unverified claims.</T></View>
   <Card t={t}><T t={t} bold>Start a discussion</T><Input t={t} value={alias} onChangeText={setAlias} placeholder="Display name (optional)"/><TextInput value={draft} onChangeText={setDraft} placeholder="Write a message…" placeholderTextColor={t.muted} multiline maxLength={2000} style={{minHeight:86,textAlignVertical:"top",padding:13,borderRadius:12,borderWidth:1,borderColor:t.border,color:t.text,marginTop:10,backgroundColor:dark?"#101C17":"#F8FBF9",fontFamily:"Roboto",fontSize:13}}/><View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between",marginTop:8}}><T t={t} size={10} muted>{draft.length}/2000</T><View style={{minWidth:118}}><Button t={t} title="Send post" busy={busy} onPress={()=>void submit()}/></View></View></Card>
   {error?<Notice t={t} tone="error">{error}</Notice>:null}
   {loading?<ActivityIndicator color={t.green} style={{marginTop:20}}/>:posts.length?posts.map(p=><View key={p.id} style={{marginTop:12,alignSelf:"stretch",backgroundColor:t.card,borderWidth:1,borderColor:t.border,borderRadius:16,padding:14,gap:8}}>
    <View style={{flexDirection:"row",alignItems:"center",gap:9}}><View style={{width:34,height:34,borderRadius:17,backgroundColor:dark?"#244638":"#DCEFE3",alignItems:"center",justifyContent:"center"}}><Feather name="user" size={16} color={t.green}/></View><View style={{flex:1,gap:2}}><T t={t} size={12} bold>{p.display_name}</T><T t={t} size={10} muted>{new Date(p.created_at).toLocaleString()}</T></View><Feather name="more-horizontal" size={18} color={t.muted}/></View>
    <T t={t} size={13}>{p.body}</T>
    <View style={{borderTopWidth:1,borderColor:t.border,paddingTop:8,flexDirection:"row",alignItems:"center",gap:6}}><Feather name="message-circle" size={14} color={t.green}/><T t={t} size={11} muted>{p.comment_count} comments</T></View>
   </View>):<Card t={t}><View style={{alignItems:"center",paddingVertical:20,gap:8}}><Feather name="message-circle" size={27} color={t.green}/><T t={t} bold>No posts yet</T><T t={t} size={12} muted>Start a useful conversation in this space.</T></View></Card>}
   <Notice t={t} tone="warn">Posts are visible to app users in this space. Polling-unit selection does not verify a person's location.</Notice>
  </>}
 </Screen>;
}
