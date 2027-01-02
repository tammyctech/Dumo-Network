import { pretty } from "./names";
import { C, SHADOW } from "./brand";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, AppState, BackHandler, Linking, FlatList, KeyboardAvoidingView, Platform, Pressable, ScrollView, StatusBar, View } from "react-native";
import { showDialog } from "./dialog";
import { TextInput } from "./text";
import { pushPermission, registerForPush, type PushPermission } from "./push";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Feather } from "@expo/vector-icons";
import { Card, Input, Notice, Screen, Select, T, theme } from "./ui";

type Unit={id:number;code:string;name:string;lga:string;ward:string};
type Post={id:number;scope:string;display_name:string;body:string;created_at:string;comment_count:number;mine?:boolean};
type RegisteredMember={id:number;name:string;polling_unit:string;code:string;lga:string;ward:string};
const NAME_KEY="polleye.community.name.v1";
const MINE_KEY="polleye.community.my-posts.v1";
const NAME_COLORS=["#c2410c","#7c3aed","#0369a1","#be185d","#15803d","#a16207"];
const nameColor=(name:string)=>NAME_COLORS[[...name].reduce((sum,c)=>sum+c.charCodeAt(0),0)%NAME_COLORS.length];
const dayLabel=(value:string)=>{const day=new Date(value),today=new Date(),yesterday=new Date(Date.now()-86400000);return day.toDateString()===today.toDateString()?"Today":day.toDateString()===yesterday.toDateString()?"Yesterday":day.toLocaleDateString("en-NG",{day:"numeric",month:"short",year:"numeric"});};
const KEY="polleye.community.polling-unit.v1";
const DEVICE_KEY="polleye.community.device-id.v1";
const CHAT_PREFS_KEY="polleye.community.chat-notifications.v1";
type ChatPrefs={enabled:boolean;unit:"all"|"replies"|"off";ward:"all"|"replies"|"off";everyone:"all"|"replies"|"off";replies:boolean;quiet:boolean};
const DEFAULT_CHAT_PREFS:ChatPrefs={enabled:true,unit:"all",ward:"all",everyone:"all",replies:true,quiet:true};
const rooms=[
 {key:"everyone",title:"Everyone",subtitle:"Open discussions across PollEye",icon:"globe",color:"#287B62"},
 {key:"lga",title:"My LGA",subtitle:"Updates from your local government",icon:"map",color:"#3976A8"},
 {key:"ward",title:"My Ward",subtitle:"Conversations in your ward",icon:"users",color:"#8A6AAE"},
 {key:"unit",title:"My Unit",subtitle:"Your selected polling-unit space",icon:"map-pin",color:"#B47B38"}
] as const;
const makeId=()=> "guest-"+Date.now().toString(36)+"-"+Math.random().toString(36).slice(2,12);
export default function Community({api,dark,onRoom,token,adminToken,onUnit}:{onUnit?:()=>void;api:string;dark:boolean;onRoom:(open:boolean)=>void;token?:string|null;adminToken?:string|null}){
 const t={...theme(dark),border:dark?"#29384d":"#E6EBEF"};
 const [units,setUnits]=useState<Unit[]>([]);
 const [saved,setSelected]=useState<Unit|null>(null);
 // The administrator can visit any room. Their choice is not saved as their own polling unit.
 const isAdmin=!!adminToken;
 const [area,setArea]=useState({lga:"",ward:"",unit:""});
 const inArea=isAdmin?units.filter(u=>u.lga===area.lga&&(!area.ward||u.ward===area.ward)&&(!area.unit||String(u.id)===area.unit)):[];
 // An LGA or ward room is reached through any unit inside it.
 const selected:Unit|null=isAdmin?(area.lga?inArea[0]??null:null):saved;
 const [scope,setScope]=useState<string|null>(null);
 const [posts,setPosts]=useState<Post[]>([]);
 const [search,setSearch]=useState("");
 const [draft,setDraft]=useState("");
 const [alias,setAlias]=useState("");
 const [device,setDevice]=useState("");
 const [roomStats,setRoomStats]=useState<Record<string,{members:number;online:number}>>({});
 const [registeredMembers,setRegisteredMembers]=useState<RegisteredMember[]>([]);
 const [membersLoading,setMembersLoading]=useState(false);
 const [loading,setLoading]=useState(true);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const [showPicker,setShowPicker]=useState(false);
 const [chatSettingsOpen,setChatSettingsOpen]=useState(false);
 const [chatPrefs,setChatPrefs]=useState<ChatPrefs>(DEFAULT_CHAT_PREFS);
 useEffect(()=>{void AsyncStorage.getItem(CHAT_PREFS_KEY).then(raw=>{if(raw){try{setChatPrefs({...DEFAULT_CHAT_PREFS,...JSON.parse(raw)});}catch{}}});},[]);
 const [push,setPush]=useState<PushPermission|null>(null);
 // Checked again on return, in case the permission was changed in phone settings.
 useEffect(()=>{if(!chatSettingsOpen)return;const check=()=>{void pushPermission().then(setPush).catch(()=>{});};check();const sub=AppState.addEventListener("change",state=>{if(state==="active")check();});return()=>sub.remove();},[chatSettingsOpen]);
 const allowPush=async()=>{
  try{
   const registered=await registerForPush(api,device,selected?.id);
   const status=await pushPermission();
   setPush(status);
   if(status==="unsupported")showDialog("Update Needed","This installed version cannot receive notifications. Install the latest PollEye APK.");
   else if(status!=="granted")showDialog("Notifications Are Off","Turn on notifications for PollEye in your phone settings.",[{text:"Not Now",style:"cancel"},{text:"Open Settings",onPress:()=>void Linking.openSettings()}]);
   else if(registered)showDialog("Notifications Are On","This phone will now receive PollEye alerts.");
   else showDialog("Not Connected Yet","Notifications are allowed, but this phone could not be registered. Check your connection and try again.");
  }catch{showDialog("Notifications","Something went wrong. Please try again.");}
 };
 const updateChatPrefs=(patch:Partial<ChatPrefs>)=>setChatPrefs(current=>{const next={...current,...patch};void AsyncStorage.setItem(CHAT_PREFS_KEY,JSON.stringify(next));return next;});
 const matches=useMemo(()=>search.trim()?units.filter(u=>[u.name,u.code,u.lga,u.ward].join(" ").toLowerCase().includes(search.toLowerCase())).slice(0,30):[],[units,search]);
 useEffect(()=>{let alive=true;(async()=>{try{const [saved,id]=await Promise.all([AsyncStorage.getItem(KEY),AsyncStorage.getItem(DEVICE_KEY)]);const guest=id||makeId();if(!id)await AsyncStorage.setItem(DEVICE_KEY,guest);if(alive)setDevice(guest);if(saved&&alive)setSelected(JSON.parse(saved) as Unit);const r=await fetch(api+"/api/public-result-reports/options");if(!r.ok)throw new Error("Polling-unit list unavailable.");const d=await r.json();if(alive)setUnits(d.polling_units||[]);}catch(e){if(alive)setError(e instanceof Error?e.message:"Could not load Community.");}finally{if(alive)setLoading(false);}})();return()=>{alive=false}},[api]);
 useEffect(()=>{if(!device)return;let alive=true;const refresh=async()=>{try{const params=new URLSearchParams({device_id:device,...(saved?{polling_unit_id:String(saved.id)}:{})});const r=await fetch(api+"/api/community/presence?"+params.toString(),{method:"POST"});if(!r.ok)throw new Error("Presence unavailable");const data=await r.json();if(alive)setRoomStats(data.rooms||{});}catch{ /* Keep the last successful counts visible during brief network interruptions. */ }};void refresh();const timer=setInterval(()=>void refresh(),30000);return()=>{alive=false;clearInterval(timer);};},[api,device,saved?.id]);
 const [mine,setMine]=useState<number[]>([]);
 const [editName,setEditName]=useState(false);
 const current=useRef("");
 const room=scope?scope+":"+(selected?.id??""):"";
 current.current=room;
 useEffect(()=>{let alive=true;void (async()=>{const [name,ids]=await Promise.all([AsyncStorage.getItem(NAME_KEY),AsyncStorage.getItem(MINE_KEY)]);if(name){if(alive)setAlias(name);}else if(token){try{const response=await fetch(api+"/api/auth/me",{headers:{Authorization:"Bearer "+token,Accept:"application/json"}});if(response.ok){const profile=await response.json();const firstName=String(profile.full_name||"").trim().split(/\s+/)[0];if(firstName&&alive){setAlias(firstName);await AsyncStorage.setItem(NAME_KEY,firstName);}}}catch{}}if(ids&&alive)setMine(JSON.parse(ids) as number[]);})().catch(()=>{});return()=>{alive=false;};},[api,token]);
 const load=async(quiet=false)=>{if(!scope)return;const asked=room;if(!quiet)setLoading(true);try{const params=new URLSearchParams({scope,...(selected?{polling_unit_id:String(selected.id)}:{}),...(device?{device_id:device}:{})});const r=await fetch(api+"/api/community/posts?"+params.toString());if(!r.ok)throw new Error("Chat is temporarily unavailable.");const d=await r.json();if(current.current===asked){setPosts(d.posts||[]);setError("");}}catch(e){if(current.current===asked)setError(e instanceof TypeError?"No connection. Trying again…":e instanceof Error?e.message:"Could not load messages.");}finally{if(current.current===asked)setLoading(false);}};
 // New messages arrive on their own while a room is open.
 useEffect(()=>{if(!scope)return;setPosts([]);setError("");void load();const timer=setInterval(()=>void load(true),5000);return()=>clearInterval(timer)},[scope,selected?.id,device]);
 const leave=()=>{setScope(null);setError("");setDraft("");setEditName(false);};
 useEffect(()=>{onRoom(!!scope||chatSettingsOpen);if(!scope&&!chatSettingsOpen)return;const back=BackHandler.addEventListener("hardwareBackPress",()=>{if(chatSettingsOpen){setChatSettingsOpen(false);return true;}leave();return true;});return()=>back.remove()},[scope,chatSettingsOpen]);
 useEffect(()=>()=>onRoom(false),[]);
 const enter=(key:string)=>{if(isAdmin){const needed=key==="lga"?area.lga:key==="ward"?area.ward:key==="unit"?area.unit:"yes";if(!needed){showDialog("Choose an Area","Pick the "+(key==="lga"?"LGA":key==="ward"?"LGA and ward":"LGA, ward and polling unit")+" at the top first.");return;}setScope(key);return;}if(key!=="everyone"&&!selected){setShowPicker(true);return;}setShowPicker(false);setScope(key);};
 const choose=async(u:Unit)=>{setSelected(u);setShowPicker(false);setSearch("");await AsyncStorage.setItem(KEY,JSON.stringify(u));onUnit?.();};
 const saveName=(value:string)=>{setAlias(value);void AsyncStorage.setItem(NAME_KEY,value);};
 const submit=async()=>{const body=draft.trim();if(!body||busy||!scope)return;setBusy(true);setError("");try{const r=await fetch(api+"/api/community/posts",{method:"POST",headers:{"Content-Type":"application/json",...(adminToken?{Authorization:"Bearer "+adminToken}:{})},body:JSON.stringify({scope,polling_unit_id:selected?.id??null,device_id:device,display_name:alias.trim()||"PollEye Guest",body})});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(typeof d.detail==="string"?d.detail:"Your message could not be sent.");if(d.id){const ids=[...mine,d.id].slice(-500);setMine(ids);void AsyncStorage.setItem(MINE_KEY,JSON.stringify(ids));}setDraft("");await load(true);}catch(e){setError(e instanceof TypeError?"Message not sent. Check your connection.":e instanceof Error?e.message:"Message not sent.");}finally{setBusy(false);}};
 const activeRoom=rooms.find(r=>r.key===scope);
 if(scope){
  const bar=dark?"#172235":C.header,barText=dark?t.text:"#ffffff";
  return <KeyboardAvoidingView style={{flex:1,backgroundColor:dark?"#0b141a":C.background}} behavior={Platform.OS==="ios"?"padding":undefined}>
   <StatusBar barStyle="light-content" backgroundColor={bar}/>
   <View style={{flexDirection:"row",alignItems:"center",gap:10,backgroundColor:bar,paddingTop:(StatusBar.currentHeight??20)+10,paddingBottom:10,paddingHorizontal:10,borderBottomWidth:1,borderColor:t.border}}>
    <Pressable accessibilityLabel="Back to Community" onPress={leave} hitSlop={8} style={{padding:6}}><Feather name="arrow-left" size={23} color={barText}/></Pressable>
    <View style={{width:40,height:40,borderRadius:20,backgroundColor:dark?"#20352D":"#DCEFE3",alignItems:"center",justifyContent:"center"}}><Feather name={activeRoom?.icon as any} size={19} color={activeRoom?.color}/></View>
    <View style={{flex:1}}><T t={t} size={16} bold color={barText}>{activeRoom?.title}</T><T t={t} size={11} color={dark?t.muted:"#C9D5E3"}>{scope==="everyone"?"All PollEye app users":scope==="lga"?selected?.lga:scope==="ward"?pretty(selected?.ward)+" · "+selected?.lga:pretty(selected?.name)}</T></View>
    {isAdmin?<View accessibilityLabel="Posting as PollEye Admin" style={{flexDirection:"row",alignItems:"center",gap:5,borderRadius:14,backgroundColor:C.primary,paddingHorizontal:10,paddingVertical:5}}><Feather name="shield" size={13} color="#ffffff"/><T t={t} size={11} bold color="#ffffff">Admin</T></View>:<Pressable accessibilityLabel="Change Your Chat Name" onPress={()=>setEditName(v=>!v)} hitSlop={8} style={{padding:8}}><Feather name="edit-3" size={19} color={dark?t.green:"#ffffff"}/></Pressable>}
   </View>
   {editName&&<View style={{flexDirection:"row",alignItems:"center",gap:10,backgroundColor:bar,paddingHorizontal:12,paddingVertical:8,borderBottomWidth:1,borderColor:t.border}}>
    <TextInput value={alias} onChangeText={saveName} maxLength={40} placeholder="Your Chat Name" placeholderTextColor={t.muted} style={{flex:1,color:t.text,fontFamily:"Roboto",fontSize:14,borderWidth:1,borderColor:t.border,borderRadius:10,paddingHorizontal:12,paddingVertical:8}}/>
    <Pressable onPress={()=>setEditName(false)} style={{padding:8}}><T t={t} bold color={t.green}>Done</T></Pressable>
   </View>}
   <View style={{flex:1}}>
    {loading&&!posts.length?<ActivityIndicator color={t.green} style={{marginTop:30}}/>:!posts.length?<View style={{alignSelf:"center",marginTop:24,marginHorizontal:30,backgroundColor:dark?"#182229":"#FFF5C4",borderRadius:10,padding:12}}><T t={t} size={12} muted>No messages yet. Say hello. Be respectful and do not share private information.</T></View>:
    <FlatList inverted data={posts} keyExtractor={p=>String(p.id)} contentContainerStyle={{paddingHorizontal:10,paddingVertical:8}} keyboardShouldPersistTaps="handled" renderItem={({item:p,index})=>{
     const own=!!p.mine||mine.includes(p.id);
     const older=posts[index+1];
     const newDay=!older||new Date(older.created_at).toDateString()!==new Date(p.created_at).toDateString();
     const first=newDay||older.display_name!==p.display_name;
     return <View>
      {newDay&&<View style={{alignSelf:"center",backgroundColor:dark?"#182229":"#ffffff",borderRadius:8,paddingHorizontal:10,paddingVertical:4,marginVertical:8}}><T t={t} size={11} muted>{dayLabel(p.created_at)}</T></View>}
      <View style={{alignSelf:own?"flex-end":"flex-start",maxWidth:"82%",minWidth:90,marginTop:first?8:2,backgroundColor:own?(dark?"#005C4B":"#D9FDD3"):(dark?"#202c33":"#ffffff"),borderRadius:12,borderTopRightRadius:own&&first?2:12,borderTopLeftRadius:!own&&first?2:12,paddingHorizontal:10,paddingTop:6,paddingBottom:4,elevation:1}}>
       {!own&&first&&(p.display_name==="PollEye Admin"?<View style={{flexDirection:"row",alignItems:"center",gap:4}}><Feather name="shield" size={12} color={t.green}/><T t={t} size={12} bold color={t.green}>PollEye Admin</T></View>:<T t={t} size={12} bold color={nameColor(p.display_name)}>{p.display_name}</T>)}
       <T t={t} size={15}>{p.body}</T>
       <T t={t} size={10} muted style={{alignSelf:"flex-end"}}>{new Date(p.created_at).toLocaleTimeString("en-NG",{hour:"2-digit",minute:"2-digit"})}</T>
      </View>
     </View>;}}/>}
   </View>
   {error?<View style={{backgroundColor:t.red,paddingHorizontal:14,paddingVertical:7}}><T t={t} size={12} color={t.redText}>{error}</T></View>:null}
   <View style={{flexDirection:"row",alignItems:"flex-end",gap:8,paddingHorizontal:8,paddingTop:6,paddingBottom:Platform.OS==="android"?20:8}}>
    <TextInput value={draft} onChangeText={setDraft} placeholder="Message" placeholderTextColor={t.muted} multiline maxLength={2000} style={{flex:1,minHeight:46,maxHeight:120,backgroundColor:dark?"#202c33":"#ffffff",color:t.text,borderRadius:23,paddingHorizontal:16,paddingVertical:11,fontFamily:"Roboto",fontSize:15}}/>
    <Pressable accessibilityLabel="Send message" disabled={busy||!draft.trim()} onPress={()=>void submit()} style={{width:46,height:46,borderRadius:23,backgroundColor:C.primary,alignItems:"center",justifyContent:"center",opacity:busy||!draft.trim()?0.55:1}}>{busy?<ActivityIndicator color="#ffffff"/>:<Feather name="send" size={20} color="#ffffff"/>}</Pressable>
   </View>
  </KeyboardAvoidingView>;
 }
 if(chatSettingsOpen){
  const bg=dark?"#0b141a":C.background,card=dark?"#172235":"#ffffff",ink=dark?"#edf3fa":C.header,muted=dark?"#aab8ca":"#5F6B66",line=dark?"#29384d":"#E6EBEF";
  const Toggle=({value,onPress}:{value:boolean;onPress:()=>void})=><Pressable accessibilityRole="switch" accessibilityState={{checked:value}} onPress={onPress} style={{width:58,height:34,borderRadius:16,backgroundColor:value?C.primary:(dark?"#465365":"#d9dfdb"),padding:5,justifyContent:"center"}}><View style={{width:26,height:26,borderRadius:14,backgroundColor:"#ffffff",alignSelf:value?"flex-end":"flex-start"}}/></Pressable>;
  const Choice=({value,onChange}:{value:"all"|"replies"|"off";onChange:(v:"all"|"replies"|"off")=>void})=><View style={{height:48,borderRadius:14,backgroundColor:dark?"#26352f":"#edf2ee",padding:4,flexDirection:"row",alignItems:"center"}}>{([{key:"all",label:"Every Message"},{key:"replies",label:"Replies"},{key:"off",label:"Off"}] as const).map(option=><Pressable key={option.key} onPress={()=>onChange(option.key)} style={{flex:1,height:40,borderRadius:11,backgroundColor:value===option.key?card:"transparent",alignItems:"center",justifyContent:"center",elevation:value===option.key?1:0,borderWidth:value===option.key?1:0,borderColor:line}}><T t={t} size={13} bold color={value===option.key?C.primary:ink}>{option.label}</T></Pressable>)}</View>;
  const RowToggle=({title,subtitle,value,onPress}:{title:string;subtitle?:string;value:boolean;onPress:()=>void})=><View style={{minHeight:60,flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:12}}><View style={{flex:1,gap:4}}><T t={t} bold size={15}>{title}</T>{subtitle&&<T t={t} size={12} muted>{subtitle}</T>}</View><Toggle value={value} onPress={onPress}/></View>;
  const Group=({title,value,onChange}:{title:string;value:"all"|"replies"|"off";onChange:(v:"all"|"replies"|"off")=>void})=><View style={{gap:13,paddingVertical:14,borderBottomWidth:1,borderColor:line}}><T t={t} size={15} bold>{title}</T><Choice value={value} onChange={onChange}/></View>;
  return <View style={{flex:1,backgroundColor:bg}}><StatusBar barStyle="light-content" backgroundColor={dark?bg:C.header}/><ScrollView contentContainerStyle={{paddingHorizontal:18,paddingTop:(StatusBar.currentHeight??20)+14,paddingBottom:20,gap:14}}><View style={{flexDirection:"row",alignItems:"center",gap:20,marginBottom:2,...(dark?{}:{backgroundColor:C.header,marginHorizontal:-18,marginTop:-(StatusBar.currentHeight??20)-14,paddingHorizontal:18,paddingTop:(StatusBar.currentHeight??20)+14,paddingBottom:14})}}><Pressable accessibilityLabel="Back to Community" onPress={()=>setChatSettingsOpen(false)} style={{width:44,height:44,borderRadius:13,backgroundColor:card,borderWidth:1,borderColor:line,alignItems:"center",justifyContent:"center"}}><Feather name="chevron-left" size={30} color={ink}/></Pressable><T t={t} size={21} bold color={dark?undefined:"#ffffff"}>Chat Notifications</T></View>
  {push&&push!=="granted"?<View style={{backgroundColor:dark?"#2d2b20":"#fffaf0",borderWidth:2,borderColor:"#eadb9a",borderRadius:16,padding:16,gap:12}}><T t={t} size={18} bold color={ink}>Allow notifications to get PollEye alerts.</T><Pressable onPress={()=>void allowPush()} style={{height:48,borderRadius:12,backgroundColor:C.primary,alignItems:"center",justifyContent:"center"}}><T t={t} size={14} bold color="#ffffff">Allow Notifications</T></Pressable></View>:null}
  <T t={t} size={12} color={muted}>You will get at most one notification a minute for each room you choose.</T>
  <View style={{...SHADOW,backgroundColor:card,borderRadius:16,borderWidth:1,borderColor:line,paddingHorizontal:16,paddingVertical:10}}><RowToggle title="Chat Notifications" subtitle={chatPrefs.enabled?"On · choose below":"Off"} value={chatPrefs.enabled} onPress={()=>updateChatPrefs({enabled:!chatPrefs.enabled})}/></View>
  <View style={{...SHADOW,backgroundColor:card,borderRadius:25,borderWidth:1,borderColor:line,paddingHorizontal:16,paddingVertical:10}}>{selected||isAdmin?<><Group title="My Unit Group" value={chatPrefs.unit} onChange={v=>updateChatPrefs({unit:v})}/><Group title="My Ward and State" value={chatPrefs.ward} onChange={v=>updateChatPrefs({ward:v})}/></>:null}<View style={{paddingTop:14,gap:13}}><T t={t} size={15} bold>Everyone</T><Choice value={chatPrefs.everyone} onChange={v=>updateChatPrefs({everyone:v})}/></View></View>
  <View style={{...SHADOW,backgroundColor:card,borderRadius:25,borderWidth:1,borderColor:line,paddingHorizontal:27,paddingVertical:17}}><RowToggle title="Replies to Me" value={chatPrefs.replies} onPress={()=>updateChatPrefs({replies:!chatPrefs.replies})}/><View style={{height:1,backgroundColor:line}}/><RowToggle title="Quiet at Night" subtitle="10 pm to 6 am" value={chatPrefs.quiet} onPress={()=>updateChatPrefs({quiet:!chatPrefs.quiet})}/></View>
  </ScrollView></View>;
 }
 return <Screen t={t}>
   <View style={{gap:5,marginBottom:8}}>
    <T t={t} size={11} bold color={t.green}>POLLEYE COMMUNITY</T>
    <T t={t} size={27} bold>Community</T>
    <T t={t} size={13} muted>Connect with other app users, exchange local information and discuss community issues respectfully.</T>
   </View>
   {isAdmin?<Card t={t}>
    <View style={{flexDirection:"row",alignItems:"center",gap:8}}><Feather name="shield" size={18} color={t.green}/><T t={t} bold size={15}>Admin: Choose an Area</T></View>
    <T t={t} size={11} muted>Your messages appear as PollEye Admin.</T>
    <Select t={t} label="LGA" value={area.lga} options={[...new Set(units.map(u=>u.lga))].sort().map(v=>({id:v,label:v}))} onChange={lga=>setArea({lga,ward:"",unit:""})}/>
    <Select t={t} label="Ward" value={area.ward} disabled={!area.lga} options={[...new Set(units.filter(u=>u.lga===area.lga).map(u=>u.ward))].sort().map(v=>({id:v,label:pretty(v)}))} onChange={ward=>setArea(a=>({lga:a.lga,ward,unit:""}))}/>
    <Select t={t} label="Polling Unit" value={area.unit} disabled={!area.ward} options={units.filter(u=>u.lga===area.lga&&u.ward===area.ward).map(u=>({id:String(u.id),label:u.code+" · "+pretty(u.name)}))} onChange={unit=>setArea(a=>({...a,unit}))}/>
   </Card>:<Pressable onPress={()=>setShowPicker(v=>!v)} style={{...SHADOW,backgroundColor:t.card,borderColor:t.border,borderWidth:1,borderRadius:17,padding:15,flexDirection:"row",alignItems:"center",gap:12}}>
    <View style={{width:42,height:42,borderRadius:14,backgroundColor:dark?"#173B30":"#E5F3EB",alignItems:"center",justifyContent:"center"}}><Feather name="map-pin" size={19} color={t.green}/></View>
    <View style={{flex:1,gap:3}}><T t={t} bold>{selected?pretty(selected.name):"Choose Your Polling Unit"}</T><T t={t} size={11} muted>{selected?pretty(selected.ward)+" · "+selected.lga:"Select a unit to open your local spaces."}</T></View>
    <Feather name={showPicker?"chevron-up":"chevron-right"} size={19} color={t.green}/>
   </Pressable>}
   {showPicker&&<Card t={t}><T t={t} bold>Find Your Polling Unit</T><Input t={t} value={search} onChangeText={setSearch} placeholder="Search unit, code, ward or LGA"/><ScrollView style={{maxHeight:230}} keyboardShouldPersistTaps="handled">{matches.map(u=><Pressable key={u.id} onPress={()=>void choose(u)} style={{paddingVertical:11,borderBottomWidth:1,borderColor:t.border,gap:3}}><T t={t} bold>{u.name}</T><T t={t} size={11} muted>{u.code} · {u.ward} · {u.lga}</T></Pressable>)}</ScrollView>{!search.trim()&&<T t={t} size={11} muted>Type to search the polling-unit list.</T>}</Card>}
   <Pressable onPress={()=>setChatSettingsOpen(true)} style={{...SHADOW,marginTop:12,backgroundColor:t.card,borderColor:t.border,borderWidth:1,borderRadius:17,padding:15,flexDirection:"row",alignItems:"center",gap:12}}>
    <View style={{width:42,height:42,borderRadius:14,backgroundColor:dark?"#173B30":"#E5F3EB",alignItems:"center",justifyContent:"center"}}><Feather name="bell" size={19} color={t.green}/></View>
    <View style={{flex:1,gap:3}}><T t={t} bold>Chat Notifications</T><T t={t} size={11} muted>Manage alerts for your community chats</T></View>
    <Feather name="chevron-right" size={19} color={t.green}/>
   </Pressable>
   <View style={{marginTop:18,marginBottom:5}}><T t={t} size={16} bold>Community Spaces</T><T t={t} size={12} muted>Tap a group to open its chat.</T></View>
   {/* Without a polling unit, only the Everyone room is shown. */}{(isAdmin||selected?rooms:rooms.slice(0,1)).map((room,index)=><Pressable key={room.key} onPress={()=>enter(room.key)} style={{...SHADOW,backgroundColor:t.card,borderColor:t.border,borderWidth:1,borderRadius:17,padding:14,marginBottom:10,flexDirection:"row",alignItems:"center",gap:13}}>
    <View style={{width:47,height:47,borderRadius:15,backgroundColor:dark?"#20352D":"#EAF4EE",alignItems:"center",justifyContent:"center"}}><Feather name={room.icon as any} size={21} color={room.color}/></View>
    <View style={{flex:1,gap:4}}><T t={t} bold size={14}>{isAdmin&&room.key!=="everyone"?room.title.replace("My ",""):room.title}</T><T t={t} muted size={11}>{isAdmin&&room.key!=="everyone"?(room.key==="lga"?area.lga:room.key==="ward"?area.ward:inArea.length&&area.unit?inArea[0].name:"")||"Choose above":room.subtitle}</T><View style={{display:isAdmin&&room.key!=="everyone"?"none":"flex",flexDirection:"row",alignItems:"center",gap:14,marginTop:3}}><View style={{flexDirection:"row",alignItems:"center",gap:4}}><Feather name="users" size={12} color={t.muted}/><T t={t} size={11} muted>{roomStats[room.key]?.members??0} members</T></View><View style={{flexDirection:"row",alignItems:"center",gap:4}}><View style={{width:7,height:7,borderRadius:4,backgroundColor:"#16A34A"}}/><T t={t} size={11} color="#16A34A">{roomStats[room.key]?.online??0} online</T></View></View></View>
    <View style={{width:31,height:31,borderRadius:11,backgroundColor:dark?"#24372F":"#F1F6F2",alignItems:"center",justifyContent:"center"}}><Feather name="chevron-right" size={18} color={t.green}/></View>
   </Pressable>)}
 </Screen>;
}
