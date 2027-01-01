import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, BackHandler, Pressable, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { Text } from "./text";
import AdminSections, { AdminSection } from "./AdminSections";

type Props = { api: string; token: string; dark: boolean; onBack: () => void; onSignOut: () => void };
type Activity = { polling_unit_id:number; polling_unit_name:string; polling_unit_code:string; lga:string; ward:string; active_devices:number; last_seen_at:string };
const green="#0F766E";
export default function AdminHome({api,token,dark,onBack,onSignOut}:Props){
 const [tab,setTab]=useState<"overview"|"push"|"sms"|"email"|AdminSection>("overview");
 const section=tab==="elections"||tab==="results"||tab==="incidents"||tab==="agents"?tab:null;
 const leave=useRef(onBack);leave.current=onBack;
 useEffect(()=>{const back=BackHandler.addEventListener("hardwareBackPress",()=>{if(tab!=="overview")setTab("overview");else leave.current();return true;});return()=>back.remove();},[tab]);
 const [activity,setActivity]=useState<Activity[]>([]);
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState("");
 const [error,setError]=useState("");
 const [title,setTitle]=useState("");
 const [body,setBody]=useState("");
 const [subject,setSubject]=useState("");
 const [audience,setAudience]=useState("everyone");
 const [history,setHistory]=useState<any[]>([]);
 const [smsAll,setSmsAll]=useState(true);
 const [emailAll,setEmailAll]=useState(true);
 const [smsCount,setSmsCount]=useState("");
 const headers={"Authorization":"Bearer "+token,"Content-Type":"application/json","Accept":"application/json"};
 const request=async(path:string,init:RequestInit={})=>{const r=await fetch(api+path,{...init,headers:{...headers,...(init.headers||{})}});const data=await r.json().catch(()=>({}));if(!r.ok)throw new Error(data.detail||"Request failed. Please try again.");return data;};
 const load=useCallback(async()=>{try{const d=await request("/api/community/admin/presence");setActivity(d.activity||[]);const h=await request("/api/notifications/admin/history");setHistory(h.notifications||[]);setError("");}catch(e){setError(e instanceof Error?e.message:"Unable to load admin data.");}},[api,token]);
 useEffect(()=>{void load();const timer=setInterval(()=>void load(),30000);return()=>clearInterval(timer);},[load]);
 const send=async()=>{if(busy)return;setBusy(true);setError("");setMessage("");try{
  if(tab==="push"){await request("/api/notifications/admin",{method:"POST",body:JSON.stringify({title,body,scope:audience,kind:"announcement"})});setMessage("Push notification published.");setTitle("");setBody("");}
  else if(tab==="sms"){const result=await request("/api/admin/sms/send",{method:"POST",body:JSON.stringify({message:body,send_to_all:smsAll})});setMessage(result.message||"SMS request accepted.");setBody("");}
  else if(tab==="email"){const result=await request("/api/admin/email/send-all",{method:"POST",body:JSON.stringify({subject,body})});setMessage("Email processed: "+result.sent+" sent, "+result.failed+" failed, "+result.skipped+" skipped.");setSubject("");setBody("");}
 }catch(e){setError(e instanceof Error?e.message:"Could not complete request.");}finally{setBusy(false);}};
 const bg=dark?"#0b1220":"#f4f7f6",card=dark?"#172235":"#fff",ink=dark?"#edf3fa":"#132440",muted=dark?"#aab8ca":"#64748b";
 const field=[s.input,dark&&s.inputDark];
 const action=(key:typeof tab,label:string,icon:keyof typeof Feather.glyphMap)=><Pressable key={key} onPress={()=>{setTab(key);setMessage("");setError("");}} style={[s.nav,tab===key&&s.navActive]}><Feather name={icon} size={18} color={tab===key?"#fff":green}/><Text style={{color:tab===key?"#fff":ink,fontWeight:"700",fontSize:12}}>{label}</Text></Pressable>;
 return <View style={[s.root,{backgroundColor:bg}]}>
  <View style={s.header}><Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel="Back to app" style={{padding:9,marginRight:8,borderRadius:10,backgroundColor:"#28405e"}}><Feather name="arrow-left" size={19} color="#fff"/></Pressable><View style={{flex:1}}><Text style={s.eyebrow}>POLLEYE ADMIN</Text><Text style={s.heading}>Control Centre</Text></View><Pressable onPress={onSignOut} style={s.signout}><Feather name="log-out" size={17} color="#fff"/><Text style={s.signoutText}>Sign out</Text></Pressable></View>
  <View style={[s.tabs,dark&&{backgroundColor:"#172235"}]}>{action("overview","Overview","grid")}{action("elections","Elections","calendar")}{action("results","Results","bar-chart-2")}{action("incidents","Incidents","flag")}{action("agents","Agents","users")}{action("push","Push","bell")}{action("sms","SMS","message-square")}{action("email","Email","mail")}</View>
  <ScrollView key={tab} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
   {error?<View style={s.error}><Text style={s.errorText}>{error}</Text></View>:null}
   {message?<View style={s.success}><Text style={s.successText}>{message}</Text></View>:null}
   {section?<AdminSections api={api} token={token} dark={dark} section={section}/>:tab==="overview"?<>
    <View style={[s.card,{backgroundColor:card}]}><Text style={[s.section,{color:ink}]}>Polling-unit activity</Text><Text style={{color:muted,fontSize:12,lineHeight:18,marginTop:4}}>Anonymous app installations recently active in each selected Rivers State polling unit. This is not a list of verified people.</Text>
     <Pressable onPress={()=>void load()} style={s.refresh}><Feather name="refresh-cw" size={15} color={green}/><Text style={{color:green,fontWeight:"700"}}>Refresh activity</Text></Pressable>
     {activity.length?activity.map((item)=><View key={item.polling_unit_id} style={s.activity}><View style={{flex:1}}><Text style={{color:ink,fontWeight:"700"}}>{item.polling_unit_name}</Text><Text style={{color:muted,fontSize:11,marginTop:3}}>{item.polling_unit_code} · {item.ward}, {item.lga} LGA</Text></View><View style={s.count}><Text style={{color:green,fontWeight:"800",fontSize:17}}>{item.active_devices}</Text><Text style={{color:muted,fontSize:9}}>ACTIVE</Text></View></View>):<Text style={{color:muted,marginTop:18}}>No recent polling-unit activity found.</Text>}
    </View>
    <View style={[s.card,{backgroundColor:card}]}><Text style={[s.section,{color:ink}]}>Recent announcements</Text>{history.slice(0,8).map((item:any)=><View key={item.id} style={s.activity}><View style={{flex:1}}><Text style={{color:ink,fontWeight:"700"}}>{item.title}</Text><Text style={{color:muted,fontSize:11,marginTop:3}}>{item.scope} · {item.read_count} reads</Text></View></View>)}{!history.length?<Text style={{color:muted,marginTop:12}}>No announcements yet.</Text>:null}</View>
   </>:<View style={[s.card,{backgroundColor:card}]}>
    <Text style={[s.section,{color:ink}]}>{tab==="push"?"Send push notification":tab==="sms"?"Send SMS":"Send email"}</Text>
    <Text style={{color:muted,fontSize:12,lineHeight:18,marginTop:5}}>{tab==="push"?"Publish an in-app announcement and deliver it to subscribed devices.":tab==="sms"?"Send a message to active registered users with valid phone numbers.":"Send an email campaign to active registered admin and agent accounts."}</Text>
    {tab==="push"?<>
      <Text style={[s.label,{color:ink}]}>Title</Text><TextInput value={title} onChangeText={setTitle} style={field} placeholder="Notification title" placeholderTextColor="#8793a3"/>
      <Text style={[s.label,{color:ink}]}>Message</Text><TextInput value={body} onChangeText={setBody} multiline style={[field,s.multiline]} placeholder="Write your announcement" placeholderTextColor="#8793a3"/>
      <Text style={[s.label,{color:ink}]}>Audience</Text><View style={s.audience}>{(["everyone"] as const).map(x=><Pressable key={x} onPress={()=>setAudience(x)} style={[s.choice,audience===x&&s.choiceActive]}><Text style={{color:audience===x?"#fff":ink,fontWeight:"700"}}>Everyone</Text></Pressable>)}</View>
    </>:<>
      {tab==="email"?<><Text style={[s.label,{color:ink}]}>Subject</Text><TextInput value={subject} onChangeText={setSubject} style={field} placeholder="Email subject" placeholderTextColor="#8793a3"/></>:null}
      <Text style={[s.label,{color:ink}]}>Message</Text><TextInput value={body} onChangeText={setBody} multiline style={[field,s.multiline]} placeholder="Write your message" placeholderTextColor="#8793a3"/>
      <Text style={{color:muted,fontSize:11,marginTop:8}}>{tab==="sms"?"Recipients: all active registered accounts with valid Nigerian phone numbers.":"Recipients: active registered admins and agents with deliverable email addresses, excluding unsubscribed users."}</Text>
    </>}
    <Pressable disabled={busy||!body.trim()||(tab==="push"&&!title.trim())||(tab==="email"&&!subject.trim())} onPress={()=>void send()} style={[s.send,(busy||!body.trim())&&{opacity:.55}]}>{busy?<ActivityIndicator color="#fff"/>:<><Feather name="send" size={17} color="#fff"/><Text style={s.sendText}> {tab==="push"?"Publish notification":tab==="sms"?"Send SMS":"Send email"}</Text></>}</Pressable>
   </View>}
  </ScrollView>
 </View>;
}
const s=StyleSheet.create({root:{flex:1},header:{backgroundColor:"#132440",paddingHorizontal:20,paddingTop:18,paddingBottom:20,flexDirection:"row",alignItems:"center"},eyebrow:{color:"#8ed8c2",fontSize:10,fontWeight:"800",letterSpacing:1.5},heading:{color:"#fff",fontSize:25,fontWeight:"800",marginTop:4},signout:{flexDirection:"row",alignItems:"center",gap:7,backgroundColor:"#28405e",paddingHorizontal:12,paddingVertical:10,borderRadius:10},signoutText:{color:"#fff",fontWeight:"700",fontSize:12},tabs:{flexDirection:"row",flexWrap:"wrap",gap:6,padding:10,backgroundColor:"#fff"},nav:{width:"23%",flexGrow:1,alignItems:"center",justifyContent:"center",gap:5,paddingVertical:10,borderRadius:10},navActive:{backgroundColor:green},content:{padding:14,paddingBottom:40,gap:12},card:{borderRadius:16,padding:17,borderWidth:1,borderColor:"#e2e8f0"},section:{fontSize:17,fontWeight:"800"},label:{fontSize:12,fontWeight:"700",marginTop:17,marginBottom:7},input:{minHeight:48,borderWidth:1,borderColor:"#cbd5e1",borderRadius:10,paddingHorizontal:12,color:"#132440",backgroundColor:"#fff",fontSize:14},inputDark:{backgroundColor:"#0b1220",borderColor:"#334155",color:"#edf3fa"},multiline:{minHeight:125,textAlignVertical:"top",paddingTop:12},audience:{flexDirection:"row",gap:8},choice:{paddingHorizontal:15,paddingVertical:10,borderRadius:9,borderWidth:1,borderColor:"#cbd5e1"},choiceActive:{backgroundColor:green,borderColor:green},send:{marginTop:22,backgroundColor:green,minHeight:50,borderRadius:11,alignItems:"center",justifyContent:"center",flexDirection:"row"},sendText:{color:"#fff",fontWeight:"800"},error:{backgroundColor:"#fff1f2",padding:12,borderRadius:10},errorText:{color:"#9f1239"},success:{backgroundColor:"#ecfdf5",padding:12,borderRadius:10},successText:{color:"#047857",fontWeight:"700"},activity:{flexDirection:"row",alignItems:"center",paddingVertical:13,borderTopWidth:1,borderTopColor:"#e8edf1"},count:{alignItems:"center",minWidth:55},refresh:{flexDirection:"row",gap:7,alignItems:"center",marginTop:13}});
