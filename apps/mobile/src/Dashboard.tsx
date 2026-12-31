import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { Feather } from "@expo/vector-icons";

type User = { id:number; full_name:string; email:string; phone_number?:string|null; role:string; is_active:boolean; must_change_password?:boolean };
type Stats = {
  election?: { id:number; name:string; election_date:string } | null;
  total_polling_units?:number; assigned_polling_units?:number; unassigned_polling_units?:number;
  submitted_polling_units?:number; submission_coverage_percent?:number|null;
  assignment_coverage_percent?:number|null; active_flags?:number|null; open_incidents?:number|null;
  valid_votes?:number|null; accredited_voters?:number|null; rejected_votes?:number|null;
  lga_progress?:Array<{lga:string;total_polling_units:number;submitted_polling_units:number;coverage_percent:number|null}>;
  recent_submissions?:Array<{id:number;submitted_at:string;lga:string;ward:string;polling_unit_name:string;polling_unit_code:string}>;
};
type Assignment = { assignment_id:string; election:{id:number;name:string;election_date:string}; polling_unit:{id:number;code:string;name:string;lga:string;ward:string;state:string} };
type Incident = { id:number; category:string; severity:string; status:string; description:string; created_at:string };
type ManagedUser = { id:number; full_name:string; email:string; role:string; is_active:boolean };
type Props = { api:string; dark:boolean; onBack:()=>void; onNavigate:(tab:"Submit"|"Report"|"Results")=>void; onLogout:()=>void };
const n=(v?:number|null)=>v==null?"—":v.toLocaleString("en-NG");
const pct=(v?:number|null)=>v==null?"—":v.toFixed(1)+"%";

export default function Dashboard({api,dark,onBack,onNavigate,onLogout}:Props){
 const [user,setUser]=useState<User|null>(null),[stats,setStats]=useState<Stats|null>(null),[assignments,setAssignments]=useState<Assignment[]>([]),[incidents,setIncidents]=useState<Incident[]>([]),[usersCount,setUsersCount]=useState<number|null>(null),[loading,setLoading]=useState(true),[refreshing,setRefreshing]=useState(false),[error,setError]=useState("");
 const load=useCallback(async()=>{
  setError("");
  try{
   const me=await fetch(api+"/api/auth/me",{credentials:"include",headers:{Accept:"application/json"}});
   if(!me.ok)throw new Error(me.status===401?"Your session has expired. Please sign in again.":"Could not load your account.");
   const profile=await me.json() as User; setUser(profile);
   const jobs:Promise<void>[]=[];
   jobs.push(fetch(api+"/api/dashboard/statistics",{credentials:"include"}).then(async r=>{if(r.ok)setStats(await r.json());}));
   jobs.push(fetch(api+"/api/operations/incidents",{credentials:"include"}).then(async r=>{if(r.ok){const d=await r.json();setIncidents(d.incidents??[]);}}));
   if(profile.role==="agent")jobs.push(fetch(api+"/api/agent/assignments",{credentials:"include"}).then(async r=>{if(r.ok){const d=await r.json();setAssignments(d.assignments??[]);}}));
   if(profile.role==="admin")jobs.push(fetch(api+"/api/admin/users",{credentials:"include"}).then(async r=>{if(r.ok){const d=await r.json();setUsersCount(d.total??0);setAdminUsers(d.users??[]);}}));
   await Promise.all(jobs);
  }catch(e){setError(e instanceof Error?e.message:"Dashboard could not be loaded.");}
  finally{setLoading(false);setRefreshing(false);}
 },[api]);
 useEffect(()=>{void load();},[load]);
 const bg=dark?"#0b1220":"#f7f8fa",card=dark?"#172235":"#ffffff",ink=dark?"#edf3fa":"#12233d",muted=dark?"#9aa9bd":"#728096",line=dark?"#29384d":"#e5eaf0";
 const isAdmin=user?.role==="admin";
 return <ScrollView style={{flex:1,backgroundColor:bg}} contentContainerStyle={s.page} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={()=>{setRefreshing(true);void load()}} tintColor="#147d72"/>}>
  <View style={s.welcome}><View style={{flex:1}}><Text style={[s.eyebrow,{color:muted}]}>{isAdmin?"ADMINISTRATOR WORKSPACE":"USER WORKSPACE"}</Text><Text style={[s.title,{color:ink}]}>Welcome, {user?.full_name?.split(" ")[0]||"User"}</Text><Text style={[s.subtitle,{color:muted}]}>{isAdmin?"State-wide monitoring and administration":"Your monitoring activity and assigned polling unit"}</Text></View><View style={s.avatar}><Feather name={isAdmin?"shield":"user"} size={22} color="#147d72"/></View></View>
  {loading?<View style={s.loading}><ActivityIndicator color="#147d72"/><Text style={{color:muted}}>Loading your dashboard…</Text></View>:error?<View style={[s.card,{backgroundColor:card,borderColor:line}]}><Text style={{color:"#b42318"}}>{error}</Text><Pressable onPress={()=>void load()} style={s.actionButton}><Text style={s.actionText}>Try again</Text></Pressable></View>:<>
   <View style={[s.banner,{backgroundColor:"#12233d"}]}><Text style={s.bannerLabel}>{stats?.election?.name||"Rivers State election monitoring"}</Text><Text style={s.bannerCopy}>Monitoring information is unofficial and does not represent an official declaration.</Text></View>
   {isAdmin?<>
    <Text style={[s.section,{color:ink}]}>State overview</Text>
    <View style={s.grid}>
     <Metric label="Polling units" value={n(stats?.total_polling_units)} icon="map-pin" card={card} ink={ink} muted={muted}/>
     <Metric label="Assigned units" value={n(stats?.assigned_polling_units)} icon="users" card={card} ink={ink} muted={muted}/>
     <Metric label="Submitted units" value={n(stats?.submitted_polling_units)} icon="file-text" card={card} ink={ink} muted={muted}/>
     <Metric label="Reporting coverage" value={pct(stats?.submission_coverage_percent)} icon="activity" card={card} ink={ink} muted={muted}/>
     <Metric label="Open incidents" value={n(stats?.open_incidents)} icon="alert-triangle" card={card} ink={ink} muted={muted}/>
     <Metric label="Review flags" value={n(stats?.active_flags)} icon="flag" card={card} ink={ink} muted={muted}/><Metric label="Registered accounts" value={n(usersCount)} icon="user-check" card={card} ink={ink} muted={muted}/>
    </View>
    <Text style={[s.section,{color:ink}]}>Administration</Text>
    <View style={[s.card,{backgroundColor:card,borderColor:line}]}>
      <RowAction title="Result monitoring" detail="View public reporting figures and LGA progress" icon="bar-chart-2" ink={ink} muted={muted} onPress={()=>onNavigate("Results")}/>
     <RowAction title="Incident centre" detail={incidents.length+" incident reports available"} icon="alert-circle" ink={ink} muted={muted} onPress={()=>onNavigate("Report")}/>
     <RowAction title="Result submission" detail="Open result submission workspace" icon="file-plus" ink={ink} muted={muted} onPress={()=>onNavigate("Submit")}/>
    </View>
    <Text style={[s.section,{color:ink}]}>LGA reporting progress</Text>
    <View style={[s.card,{backgroundColor:card,borderColor:line}]}>
     {(stats?.lga_progress??[]).slice(0,12).map(x=><View key={x.lga} style={s.progressRow}><View style={s.progressHead}><Text style={[s.rowTitle,{color:ink}]}>{x.lga}</Text><Text style={[s.rowMeta,{color:muted}]}>{n(x.submitted_polling_units)} / {n(x.total_polling_units)} · {pct(x.coverage_percent)}</Text></View><View style={s.track}><View style={[s.fill,{width:Math.max(0,Math.min(100,x.coverage_percent??0))+"%"}]}/></View></View>)}
     {!stats?.lga_progress?.length&&<Text style={{color:muted}}>No LGA reporting data available yet.</Text>}
    </View>
   </>:<>
    <Text style={[s.section,{color:ink}]}>Your overview</Text>
    <View style={s.grid}>
     <Metric label="Assigned units" value={n(assignments.length?new Set(assignments.map(a=>a.polling_unit.id)).size:0)} icon="map-pin" card={card} ink={ink} muted={muted}/>
     <Metric label="Area reporting" value={pct(stats?.submission_coverage_percent)} icon="activity" card={card} ink={ink} muted={muted}/>
     <Metric label="Open incidents" value={n(incidents.filter(i=>i.status==="open"||i.status==="investigating").length)} icon="alert-triangle" card={card} ink={ink} muted={muted}/>
     <Metric label="Area submissions" value={n(stats?.recent_submissions?.length??0)} icon="file-text" card={card} ink={ink} muted={muted}/>
    </View>
    <Text style={[s.section,{color:ink}]}>Your polling-unit assignments</Text>
    <View style={[s.card,{backgroundColor:card,borderColor:line}]}>
     {assignments.length?assignments.map(a=><View key={a.assignment_id} style={[s.assignment,{borderBottomColor:line}]}><Text style={[s.rowTitle,{color:ink}]}>{a.polling_unit.code} · {a.polling_unit.name}</Text><Text style={[s.rowMeta,{color:muted}]}>{a.polling_unit.ward}, {a.polling_unit.lga}</Text><Text style={[s.rowMeta,{color:muted,marginTop:5}]}>{a.election.name}</Text></View>):<Text style={{color:muted}}>No polling-unit assignment is currently linked to this account.</Text>}
    </View>
    <Text style={[s.section,{color:ink}]}>Your activity</Text>
    <View style={[s.card,{backgroundColor:card,borderColor:line}]}>
     <RowAction title="Submit a result" detail="Enter the result for an assigned polling unit" icon="file-plus" ink={ink} muted={muted} onPress={()=>onNavigate("Submit")}/>
     <RowAction title="Report an incident" detail="Submit a monitoring or operational report" icon="alert-circle" ink={ink} muted={muted} onPress={()=>onNavigate("Report")}/>
     <RowAction title="Recent area submissions" detail="See reporting figures in your assigned area" icon="bar-chart-2" ink={ink} muted={muted} onPress={()=>onNavigate("Results")}/>
    </View>
   </>}
   <Text style={[s.section,{color:ink}]}>Account</Text>
   <View style={[s.card,{backgroundColor:card,borderColor:line}]}>
    <Text style={[s.rowTitle,{color:ink}]}>{user?.full_name}</Text><Text style={[s.rowMeta,{color:muted}]}>{user?.email}</Text><Text style={[s.rowMeta,{color:muted}]}>{user?.phone_number||"No phone number added"} · {user?.role}</Text>
    {user?.must_change_password?<Text style={s.warning}>Password update required. Please use the account security page on the website.</Text>:null}
    <Pressable onPress={onLogout} style={[s.logout,{borderColor:line}]}><Feather name="log-out" color="#b42318" size={16}/><Text style={{color:"#b42318",fontWeight:"700"}}>Sign out</Text></Pressable>
   </View>
  </>}
 </ScrollView>;
}
function Metric({label,value,icon,card,ink,muted}:{label:string;value:string;icon:keyof typeof Feather.glyphMap;card:string;ink:string;muted:string}){return <View style={[s.metric,{backgroundColor:card}]}><Feather name={icon} size={18} color="#147d72"/><Text style={[s.metricValue,{color:ink}]}>{value}</Text><Text style={[s.metricLabel,{color:muted}]}>{label}</Text></View>}
function RowAction({title,detail,icon,ink,muted,onPress}:{title:string;detail:string;icon:keyof typeof Feather.glyphMap;ink:string;muted:string;onPress:()=>void}){return <Pressable onPress={onPress} style={s.rowAction}><View style={s.actionIcon}><Feather name={icon} color="#147d72" size={18}/></View><View style={{flex:1}}><Text style={[s.rowTitle,{color:ink}]}>{title}</Text><Text style={[s.rowMeta,{color:muted}]}>{detail}</Text></View><Feather name="chevron-right" color={muted} size={18}/></Pressable>}
const s=StyleSheet.create({
 page:{padding:18,paddingBottom:32},welcome:{flexDirection:"row",alignItems:"center",marginBottom:18},eyebrow:{fontSize:10,fontWeight:"800",letterSpacing:1.4},title:{fontSize:25,fontWeight:"800",marginTop:5},subtitle:{fontSize:12,marginTop:4,lineHeight:18},avatar:{width:46,height:46,borderRadius:23,backgroundColor:"#e8f4f1",alignItems:"center",justifyContent:"center"},banner:{borderRadius:15,padding:16,marginBottom:18},bannerLabel:{color:"#fff",fontSize:15,fontWeight:"800"},bannerCopy:{color:"#cbd5e1",fontSize:11,lineHeight:17,marginTop:6},section:{fontSize:16,fontWeight:"800",marginTop:18,marginBottom:10},grid:{flexDirection:"row",flexWrap:"wrap",gap:10},metric:{width:"48%",minHeight:106,borderRadius:13,padding:13,borderWidth:1,borderColor:"#e7ebf0"},metricValue:{fontSize:21,fontWeight:"800",marginTop:8},metricLabel:{fontSize:11,marginTop:3},card:{borderWidth:1,borderRadius:14,padding:14},rowAction:{minHeight:66,flexDirection:"row",alignItems:"center",gap:12,borderBottomWidth:1,borderBottomColor:"#edf0f4"},actionIcon:{width:36,height:36,borderRadius:10,backgroundColor:"#e8f4f1",alignItems:"center",justifyContent:"center"},rowTitle:{fontSize:13,fontWeight:"800"},rowMeta:{fontSize:11,marginTop:4},progressRow:{marginBottom:14},progressHead:{flexDirection:"row",justifyContent:"space-between",gap:8,marginBottom:7},track:{height:7,borderRadius:8,backgroundColor:"#e8edf2",overflow:"hidden"},fill:{height:7,borderRadius:8,backgroundColor:"#147d72"},assignment:{paddingVertical:12,borderBottomWidth:1},loading:{padding:35,alignItems:"center",gap:12},actionButton:{backgroundColor:"#147d72",padding:12,borderRadius:9,alignSelf:"flex-start",marginTop:12},actionText:{color:"#fff",fontWeight:"700"},warning:{color:"#9a6700",fontSize:12,marginTop:12},logout:{marginTop:16,borderWidth:1,borderRadius:10,padding:12,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:8}
});
