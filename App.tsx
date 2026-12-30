import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, AppState, FlatList, Image, KeyboardAvoidingView, Modal, Platform, Pressable, RefreshControl, ScrollView, StatusBar, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import * as SecureStore from 'expo-secure-store';
import * as Crypto from 'expo-crypto';
import { File } from 'expo-file-system';
import { toJalaali, toGregorian, jalaaliMonthLength } from 'jalaali-js';

const API = 'https://radpa-server.onrender.com/api';
const OWNED_KEY = 'radpa.mobile.owned-ads.v1';
const palette = { bg:'#FFF7ED', ink:'#252525', muted:'#77736E', green:'#12A99B', dark:'#087F76', mint:'#E3F6F2', white:'#FFFDF9', line:'#EEE5DA', red:'#D95E08', orange:'#F47716' };
type Ad = { id:string; adType:string; status:string; animalCategory:string; animalType:string; animalName?:string|null; description:string; imageUrl?:string|null; imageUrls?:string[]; location:string; seenAt?:string|null; createdAt?:string; expiresAt?:string|null; posterName?:string; contact?:{method:string;phone?:string|null;telegram?:string|null} };
type Owned = { id:string; token:string };
const typeLabel:any = { LOST:'گمشده', FOUND:'پیدا شده', SIGHTED:'حیوان دیده‌شده' };
const categoryLabel:any = { DOG:'سگ', CAT:'گربه', BIRD:'پرنده', OTHER:'سایر' };
const faDate = (v?:string|null) => v ? new Date(v).toLocaleDateString('fa-IR') : 'ثبت نشده';

async function api<T=any>(path:string, init?:RequestInit):Promise<T> {
  const attempts = (!init?.method || init.method.toUpperCase()==='GET') ? 3 : 1;
  let lastError:any;
  for (let attempt=0; attempt<attempts; attempt++) {
    try {
      const response = await fetch(API + path, { ...init, headers:{ Accept:'application/json', ...(init?.headers || {}) } });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || 'ارتباط با سرور برقرار نشد.');
      return data;
    } catch(error:any) {
      lastError=error;
      if (attempt+1<attempts && (error instanceof TypeError || /Network request failed|ConnectException|Failed to connect/i.test(String(error.message)))) {
        await new Promise(resolve=>setTimeout(resolve,1600*(attempt+1)));
        continue;
      }
      throw error;
    }
  }
  throw lastError || new Error('ارتباط با سرور برقرار نشد.');
}
async function createToken() {
  const bytes = await Crypto.getRandomBytesAsync(32);
  return Array.from(bytes).map(v => v.toString(16).padStart(2,'0')).join('');
}
function Chip({label,active,onPress}:any) {
  return <Pressable onPress={onPress} style={[s.chip,active&&s.chipActive]}><Text style={[s.chipText,active&&s.chipTextActive]}>{label}</Text></Pressable>;
}
function Button({label,onPress,secondary,disabled}:any) {
  return <Pressable disabled={disabled} onPress={onPress} style={[s.button,secondary&&s.buttonSecondary,disabled&&{opacity:.5}]}><Text style={[s.buttonText,secondary&&{color:palette.green}]}>{label}</Text></Pressable>;
}
function Field({label,value,onChangeText,placeholder,multiline,keyboardType}:any) {
  return <View style={s.field}><Text style={s.label}>{label}</Text><TextInput value={value} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor="#9AA7A2" textAlign="right" multiline={multiline} keyboardType={keyboardType} style={[s.input,multiline&&s.multiline]}/></View>;
}

export default function App() {
  const insets = useSafeAreaInsets();
  const [tab,setTab] = useState('home');
  const [ads,setAds] = useState<Ad[]>([]);
  const [mine,setMine] = useState<Ad[]>([]);
  const [selected,setSelected] = useState<Ad|null>(null);
  const [kind,setKind] = useState('ALL');
  const [category,setCategory] = useState('ALL');
  const [search,setSearch] = useState('');
  const [page,setPage] = useState(1);
  const [pages,setPages] = useState(1);
  const [loading,setLoading] = useState(true);
  const [refreshing,setRefreshing] = useState(false);
  const [notice,setNotice] = useState('');

  const loadAds = useCallback(async (p=1,append=false) => {
    try {
      if (!append) setLoading(true);
      const q = new URLSearchParams({page:String(p),limit:'20'});
      if (kind!=='ALL') q.set('adType',kind);
      if (category!=='ALL') q.set('animalCategory',category);
      if (search.trim()) q.set('search',search.trim());
      const result = await api('/ads?'+q.toString());
      setAds((old:Ad[]) => append ? [...old,...result.ads] : result.ads);
      setPage(p); setPages(result.totalPages || 1);
    } catch(e:any) { setNotice(e.message); }
    finally { setLoading(false); setRefreshing(false); }
  },[kind,category,search]);

  const loadMine = useCallback(async () => {
    try {
      const raw = await SecureStore.getItemAsync(OWNED_KEY);
      const saved:Owned[] = raw ? JSON.parse(raw) : [];
      const rows = await Promise.all(saved.map(async item => {
        try { return (await api('/ads/'+item.id+'/manage',{headers:{'X-Ad-Owner-Token':item.token}})).ad; }
        catch { return null; }
      }));
      setMine(rows.filter(Boolean));
    } catch { setMine([]); }
  },[]);

  useEffect(()=>{loadAds(1);},[loadAds]);
  useEffect(()=>{if(tab==='mine')loadMine();},[tab,loadMine]);

  // Keep the app aligned with the website's live database changes (admin edits/deletions included).
  useEffect(()=>{
    const refreshVisibleData=()=>{
      if(AppState.currentState!=='active') return;
      if(tab==='home') loadAds(1);
      if(tab==='mine') loadMine();
    };
    const subscription=AppState.addEventListener('change',state=>{
      if(state==='active') refreshVisibleData();
    });
    const timer=setInterval(refreshVisibleData,30000);
    return ()=>{subscription.remove();clearInterval(timer);};
  },[tab,loadAds,loadMine]);

  const openAd = async (ad:Ad) => {
    setSelected(ad);
    try { setSelected((await api('/ads/'+ad.id)).ad); }
    catch(e:any) { setNotice(e.message); }
  };

  const manage = async (ad:Ad,action:string) => {
    const raw = await SecureStore.getItemAsync(OWNED_KEY);
    const saved:Owned[] = raw ? JSON.parse(raw) : [];
    const owner = saved.find(x=>x.id===ad.id);
    if (!owner) { Alert.alert('دسترسی موجود نیست','کلید مدیریت این آگهی در این دستگاه پیدا نشد.'); return; }
    const run = async () => {
      try {
        const method = action==='delete' ? 'DELETE' : 'POST';
        await api('/ads/'+ad.id+(action==='delete'?'':'/'+action),{
          method,headers:{'X-Ad-Owner-Token':owner.token,'Content-Type':'application/json'},
          body:action==='delete'?undefined:'{}'
        });
        if(action==='delete') await SecureStore.setItemAsync(OWNED_KEY,JSON.stringify(saved.filter(x=>x.id!==ad.id)));
        await loadMine(); await loadAds(1);
        Alert.alert('انجام شد',action==='resolve'?'آگهی به‌عنوان پیدا‌شده ثبت شد.':action==='renew'?'اعتبار آگهی ۳۰ روز تمدید شد.':'آگهی حذف شد.');
      } catch(e:any) { Alert.alert('خطا',e.message); }
    };
    Alert.alert(action==='delete'?'حذف آگهی':action==='resolve'?'پیدا شد':'تمدید آگهی',
      action==='delete'?'این آگهی برای همیشه حذف شود؟':'این عملیات انجام شود؟',
      [{text:'انصراف',style:'cancel'},{text:'تأیید',style:action==='delete'?'destructive':'default',onPress:run}]);
  };

  if (selected) return <Details ad={selected} onBack={()=>setSelected(null)}/>;

  return <View style={s.screen}>
    <StatusBar barStyle="dark-content"/>
    <View style={s.header}>
      <View><Text style={s.brand}>ردپا</Text></View>
      <View style={s.logo}><Image source={require("./assets/site-hero.png")} style={s.logoImage}/></View>
    </View>
    {notice ? <Pressable onPress={()=>setNotice('')} style={s.notice}><Text style={s.noticeText}>{notice}  ×</Text></Pressable> : null}

    {tab==='home' ? <ScrollView style={{flex:1}} contentContainerStyle={{paddingBottom:12}} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={refreshing} onRefresh={()=>{setRefreshing(true);loadAds(1);}} tintColor={palette.green}/>}>
      <View style={s.hero}>
        <Image source={require("./assets/site-hero.png")} style={s.heroArt}/>
        <View style={s.heroContent}>
          <Text style={s.heroTitle}>ردپا؛ راهی برای پیدا کردن و پیدا شدن</Text>
          <Text style={s.heroSub}>شاید همین‌جا، کسی منتظر پیدا شدن است.</Text>
          <Pressable style={s.heroButton} onPress={()=>setTab('post')}><Text style={s.heroButtonText}>＋ ثبت آگهی</Text></Pressable>
        </View>
      </View>
      <View style={s.listHeader}><Text style={s.sectionTitle}>آگهی‌های تازه</Text><Text style={s.muted}>{ads.length} آگهی</Text></View>
      <TextInput value={search} onChangeText={setSearch} onSubmitEditing={()=>loadAds(1)} placeholder="جست‌وجوی حیوان، نام یا شهر..." placeholderTextColor="#98A49F" style={s.search} textAlign="right" returnKeyType="search"/>
      <View style={s.filterPanel}>
        <View style={s.filterHeading}><Text style={s.filterLabel}>فیلتر آگهی‌ها</Text><Pressable onPress={()=>{setKind('ALL');setCategory('ALL');setSearch('');}}><Text style={s.resetText}>پاک‌کردن همه</Text></Pressable></View>
        <Text style={s.filterCaption}>نوع آگهی</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.filterScroll}>
          {[['ALL','همه'],['LOST','گمشده'],['FOUND','پیدا شده'],['SIGHTED','دیده‌شده']].map(([v,l])=><Chip key={v} label={l} active={kind===v} onPress={()=>setKind(v)}/>)}
        </ScrollView>
        <Text style={s.filterCaption}>نوع حیوان</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.filterScroll}>
          {[['ALL','همه حیوانات'],['DOG','سگ'],['CAT','گربه'],['BIRD','پرنده'],['OTHER','سایر']].map(([v,l])=><Chip key={v} label={l} active={category===v} onPress={()=>setCategory(v)}/>)}
        </ScrollView>
      </View>
      {loading ? <ActivityIndicator color={palette.green} style={{marginTop:30}}/> :
        ads.length ? ads.map(item=><AdCard key={item.id} ad={item} onPress={()=>openAd(item)}/>) :
        <View style={s.empty}><Text style={s.emptyTitle}>آگهی‌ای پیدا نشد</Text><Text style={s.muted}>فیلترها را تغییر بده یا اولین آگهی را ثبت کن.</Text></View>}
      {page<pages ? <View style={{paddingHorizontal:15,paddingBottom:16}}><Button label="نمایش آگهی‌های بیشتر" secondary onPress={()=>loadAds(page+1,true)}/></View> : <View style={{height:16}}/>}
    </ScrollView> : null}

    {tab==='post' ? <CreateAd onDone={async(id,token)=>{
      const raw=await SecureStore.getItemAsync(OWNED_KEY),saved:Owned[]=raw?JSON.parse(raw):[];
      await SecureStore.setItemAsync(OWNED_KEY,JSON.stringify([{id,token},...saved.filter(x=>x.id!==id)]));
      setTab('mine');await loadMine();await loadAds(1);
      Alert.alert('آگهی ثبت شد','آگهی منتشر شد و کلید مدیریت آن به‌صورت امن روی همین دستگاه ذخیره شد.');
    }}/> : null}

    {tab==='mine' ? <View style={{flex:1}}>
      <Text style={s.sectionTitle}>آگهی‌های من</Text><Text style={s.help}>آگهی‌هایی که با همین دستگاه ثبت کرده‌ای.</Text>
      <FlatList data={mine} keyExtractor={a=>a.id} contentContainerStyle={s.list} refreshing={refreshing} onRefresh={loadMine}
        renderItem={({item})=><View><AdCard ad={item} onPress={()=>openAd(item)}/><View style={s.manageRow}>
          {item.status==='ACTIVE'?<Chip label="پیدا شد" active={false} onPress={()=>manage(item,'resolve')}/>:null}
          <Chip label="تمدید ۳۰ روزه" active={false} onPress={()=>manage(item,'renew')}/>
          <Chip label="حذف" active={false} onPress={()=>manage(item,'delete')}/>
        </View></View>}
        ListEmptyComponent={<View style={s.empty}><Text style={s.emptyTitle}>هنوز آگهی‌ای ثبت نکرده‌ای</Text><Button label="ثبت اولین آگهی" onPress={()=>setTab('post')}/></View>}
      />
    </View> : null}

    <View style={[s.bottomNav,{height:64+insets.bottom,paddingBottom:Math.max(insets.bottom,8)+4}]}>
      {[['home','⌕','آگهی‌ها'],['post','＋','ثبت آگهی'],['mine','♙','آگهی‌های من']].map(([v,icon,label])=>
        <Pressable key={v} onPress={()=>setTab(v)} style={s.navItem}>
          <Text style={[s.navIcon,tab===v&&{color:palette.green}]}>{icon}</Text>
          <Text style={[s.navLabel,tab===v&&{color:palette.green,fontWeight:'800'}]}>{label}</Text>
        </Pressable>)}
    </View>
  </View>;
}

function AdCard({ad,onPress}:{ad:Ad;onPress:()=>void}) {
  return <Pressable onPress={onPress} style={s.adCard}>
    {ad.imageUrl?<Image source={{uri:ad.imageUrl}} style={s.adImage}/>:<View style={[s.adImage,s.imagePlaceholder]}><Text>🐾</Text></View>}
    <View style={s.adInfo}>
      <View style={s.metaRow}><Text style={[s.badge,ad.adType==='FOUND'&&s.badgeFound,ad.adType==='SIGHTED'&&s.badgeSeen]}>{typeLabel[ad.adType]}</Text><Text style={s.muted}>{faDate(ad.createdAt)}</Text></View>
      <Text style={s.adTitle}>{ad.animalName||ad.animalType}</Text>
      <Text style={s.adDescription} numberOfLines={2}>{ad.description}</Text>
      <Text style={s.location}>⌖  {ad.location}</Text>
    </View>
  </Pressable>;
}

function Details({ad,onBack}:{ad:Ad;onBack:()=>void}) {
  const [index,setIndex]=useState(0);
  const images=(ad.imageUrls?.length?ad.imageUrls:[ad.imageUrl]).filter(Boolean) as string[];
  return <View style={s.screen}>
    <StatusBar barStyle="dark-content"/>
    <View style={s.detailHeader}><Pressable onPress={onBack}><Text style={s.back}>→ بازگشت</Text></Pressable><Text style={s.detailHeaderTitle}>جزئیات آگهی</Text></View>
    <ScrollView contentContainerStyle={s.detailContent}>
      {images.length>0?<><Image source={{uri:images[index]}} style={s.detailImage}/>{images.length>1?<View style={s.gallery}>
        <Pressable onPress={()=>setIndex((index+images.length-1)%images.length)}><Text style={s.galleryArrow}>‹</Text></Pressable>
        <Text style={s.muted}>{index+1} از {images.length}</Text>
        <Pressable onPress={()=>setIndex((index+1)%images.length)}><Text style={s.galleryArrow}>›</Text></Pressable>
      </View>:null}</>:null}
      <Text style={s.detailBadge}>{typeLabel[ad.adType]} · {categoryLabel[ad.animalCategory]}</Text>
      <Text style={s.detailTitle}>{ad.animalName||ad.animalType}</Text>
      <Text style={s.detailDescription}>{ad.description}</Text>
      <View style={s.panel}><Info label="محل" value={ad.location}/><Info label="زمان مشاهده" value={faDate(ad.seenAt)}/><Info label="تاریخ ثبت" value={faDate(ad.createdAt)}/>{ad.posterName?<Info label="ثبت‌کننده" value={ad.posterName}/>:null}</View>
      {ad.contact?<View style={s.panel}><Text style={s.contactTitle}>راه ارتباطی</Text>{ad.contact.phone?<Info label="تلفن" value={ad.contact.phone}/>:null}{ad.contact.telegram?<Info label="تلگرام" value={ad.contact.telegram}/>:null}</View>:null}
    </ScrollView>
  </View>;
}
function Info({label,value}:{label:string;value:string}) {
  return <View style={s.infoRow}><Text style={s.infoValue}>{value||'—'}</Text><Text style={s.muted}>{label}</Text></View>;
}

const jalaliMonths=['فروردین','اردیبهشت','خرداد','تیر','مرداد','شهریور','مهر','آبان','آذر','دی','بهمن','اسفند'];
const faDigits=(value:number|string)=>String(value).replace(/\\d/g,d=>'۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
function JalaliDateField({value,onChange}:{value:string;onChange:(v:string)=>void}) {
  const now=new Date();
  const today=toJalaali(now.getFullYear(),now.getMonth()+1,now.getDate());
  const initial=value ? (()=>{const d=new Date(value);return toJalaali(d.getFullYear(),d.getMonth()+1,d.getDate());})() : today;
  const [visible,setVisible]=useState(false);
  const [year,setYear]=useState(initial.jy);
  const [month,setMonth]=useState(initial.jm);
  const [picked,setPicked]=useState(initial.jd);
  const [hasPicked,setHasPicked]=useState(!!value);
  const first=toGregorian(year,month,1);
  const offset=(new Date(first.gy,first.gm-1,first.gd).getDay()+1)%7;
  const days=jalaaliMonthLength(year,month);
  const move=(delta:number)=>{let y=year,m=month+delta;if(m<1){m=12;y--;}if(m>12){m=1;y++;}setYear(y);setMonth(m);};
  const choose=(day:number)=>{
    const g=toGregorian(year,month,day);
    const date=new Date(g.gy,g.gm-1,g.gd,12,0,0);
    onChange(date.toISOString());setPicked(day);setHasPicked(true);setVisible(false);
  };
  const label=hasPicked?(()=>{const d=new Date(value);const j=toJalaali(d.getFullYear(),d.getMonth()+1,d.getDate());return faDigits(j.jd)+' '+jalaliMonths[j.jm-1]+' '+faDigits(j.jy);})():'انتخاب تاریخ شمسی';
  return <View style={s.field}>
    <Text style={s.label}>تاریخ مشاهده (اختیاری)</Text>
    <Pressable onPress={()=>setVisible(true)} style={[s.input,{justifyContent:'center'}]}><Text style={{textAlign:'right',color:hasPicked?palette.ink:'#9AA7A2',fontSize:13}}>{label}</Text></Pressable>
    {hasPicked?<Pressable onPress={()=>{onChange('');setHasPicked(false);}}><Text style={{textAlign:'right',color:palette.dark,fontSize:11,marginTop:5}}>حذف تاریخ</Text></Pressable>:null}
    <Modal visible={visible} transparent animationType="fade" onRequestClose={()=>setVisible(false)}>
      <View style={s.dateOverlay}><View style={s.dateDialog}>
        <View style={s.dateTop}><Pressable onPress={()=>move(1)}><Text style={s.dateArrow}>‹</Text></Pressable><Text style={s.dateMonth}>{jalaliMonths[month-1]} {faDigits(year)}</Text><Pressable onPress={()=>move(-1)}><Text style={s.dateArrow}>›</Text></Pressable></View>
        <View style={s.calendarGrid}>{['ش','ی','د','س','چ','پ','ج'].map((d,i)=><Text key={i} style={s.weekDay}>{d}</Text>)}
          {Array.from({length:offset},(_,i)=><View key={'blank'+i} style={s.dayCell}/>)}
          {Array.from({length:days},(_,i)=>i+1).map(day=><Pressable key={day} onPress={()=>choose(day)} style={[s.dayCell,picked===day&&hasPicked&&s.daySelected]}><Text style={[s.dayText,picked===day&&hasPicked&&s.daySelectedText]}>{faDigits(day)}</Text></Pressable>)}
        </View>
        <Pressable onPress={()=>setVisible(false)} style={s.dateCancel}><Text style={s.dateCancelText}>بستن</Text></Pressable>
      </View></View>
    </Modal>
  </View>;
}

function CreateAd({onDone}:{onDone:(id:string,token:string)=>Promise<void>}) {
  const [adType,setAdType]=useState('LOST'),[animalCategory,setAnimalCategory]=useState('CAT');
  const [animalType,setAnimalType]=useState(''),[animalName,setAnimalName]=useState('');
  const [description,setDescription]=useState(''),[location,setLocation]=useState('');
  const [seenAt,setSeenAt]=useState(''),[posterName,setPosterName]=useState('');
  const [contactMethod,setContactMethod]=useState('PHONE'),[phone,setPhone]=useState(''),[telegram,setTelegram]=useState('');
  const [photos,setPhotos]=useState<ImagePicker.ImagePickerAsset[]>([]),[saving,setSaving]=useState(false);

  const choosePhotos=async()=>{
    const permission=await ImagePicker.requestMediaLibraryPermissionsAsync();
    if(!permission.granted){Alert.alert('دسترسی لازم است','برای انتخاب عکس اجازه دسترسی به تصاویر را بده.');return;}
    const result=await ImagePicker.launchImageLibraryAsync({mediaTypes:['images'],allowsMultipleSelection:true,selectionLimit:3,quality:0.82,orderedSelection:true});
    if(!result.canceled)setPhotos(result.assets.slice(0,3));
  };
  const submit=async()=>{
    if(!animalType.trim()||!location.trim()||!photos.length){Alert.alert('اطلاعات ناقص','نوع حیوان، محل و حداقل یک عکس لازم است.');return;}
    if((contactMethod==='PHONE'&&!phone.trim())||(contactMethod==='TELEGRAM'&&!telegram.trim())||(contactMethod==='BOTH'&&(!phone.trim()||!telegram.trim()))){Alert.alert('اطلاعات تماس ناقص','روش تماس انتخاب‌شده را کامل کن.');return;}
    setSaving(true);
    try{
      const imageUrls:string[]=[];
      for(const photo of photos){
        const form=new FormData();
        form.append('photo',new File(photo.uri),photo.fileName||'radpa.jpg');
        const uploaded=await api('/uploads/image',{method:'POST',body:form});
        imageUrls.push(uploaded.imageUrl);
      }
      const ownerToken=await createToken();
      const payload={adType,animalCategory,animalType:animalType.trim(),animalName:animalName.trim(),description:description.trim(),imageUrl:imageUrls[0],imageUrls,location:location.trim(),seenAt:seenAt||null,posterName:posterName.trim(),contactMethod,phone:phone.trim(),telegram:telegram.trim(),ownerToken};
      const result=await api('/ads',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
      await onDone(result.ad.id,ownerToken);
    }catch(e:any){Alert.alert('ثبت آگهی انجام نشد',e.message);}
    finally{setSaving(false);}
  };

  return <KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS==='ios'?'padding':undefined}>
    <ScrollView contentContainerStyle={s.form} keyboardShouldPersistTaps="handled">
      <Text style={s.sectionTitle}>ثبت آگهی</Text><Text style={s.help}>اطلاعات را دقیق وارد کن تا شانس پیدا شدن بیشتر شود.</Text>
      <Text style={s.label}>نوع آگهی</Text><View style={s.options}>
        {[['LOST','حیوانم گم شده'],['FOUND','حیوانی پیدا کرده‌ام'],['SIGHTED','حیوانی دیده‌ام']].map(([v,l])=><Chip key={v} label={l} active={adType===v} onPress={()=>setAdType(v)}/>)}
      </View>
      <Text style={s.label}>دسته حیوان</Text><View style={s.options}>
        {[['DOG','سگ'],['CAT','گربه'],['BIRD','پرنده'],['OTHER','سایر']].map(([v,l])=><Chip key={v} label={l} active={animalCategory===v} onPress={()=>setAnimalCategory(v)}/>)}
      </View>
      <Field label="نوع / گونه حیوان *" value={animalType} onChangeText={setAnimalType} placeholder="مثلاً گربه پرشین، ژرمن، یاکریم..."/>
      <Field label="نام حیوان (اختیاری)" value={animalName} onChangeText={setAnimalName} placeholder="نام حیوان"/>
      <Field label="توضیحات" value={description} onChangeText={setDescription} placeholder="ویژگی‌های ظاهری و نشانه‌های خاص..." multiline/>
      <Field label="محل مشاهده یا گم‌شدن *" value={location} onChangeText={setLocation} placeholder="شهر، محله یا نشانی تقریبی"/>
      <JalaliDateField value={seenAt} onChange={setSeenAt}/>
      <Text style={s.label}>عکس‌ها * (حداکثر ۳ عکس)</Text>
      <View style={s.photoRow}>{photos.map(p=><Image key={p.uri} source={{uri:p.uri}} style={s.photoThumb}/>)}
        <Pressable onPress={choosePhotos} style={s.addPhoto}><Text style={s.plus}>＋</Text><Text style={s.muted}>انتخاب عکس</Text></Pressable>
      </View>
      <Field label="نام ثبت‌کننده (اختیاری)" value={posterName} onChangeText={setPosterName} placeholder="در صورت تمایل نام خود را وارد کن"/>
      <Text style={s.label}>روش تماس</Text><View style={s.options}>
        {[['PHONE','تلفن'],['TELEGRAM','تلگرام'],['BOTH','هر دو']].map(([v,l])=><Chip key={v} label={l} active={contactMethod===v} onPress={()=>setContactMethod(v)}/>)}
      </View>
      {contactMethod!=='TELEGRAM'?<Field label="شماره تلفن *" value={phone} onChangeText={setPhone} placeholder="شماره تماس" keyboardType="phone-pad"/>:null}
      {contactMethod!=='PHONE'?<Field label="شناسه تلگرام *" value={telegram} onChangeText={setTelegram} placeholder="@username"/>:null}
      <Text style={s.privacy}>نشانی منزل لازم نیست؛ محل تقریبی کافی است. کلید مدیریت آگهی روی همین دستگاه ذخیره می‌شود. پاک‌کردن داده‌های برنامه ممکن است دسترسی مدیریت را از بین ببرد.</Text>
      <Button label={saving?'در حال ثبت…':'انتشار آگهی'} onPress={submit} disabled={saving}/>
      {saving?<ActivityIndicator color={palette.green} style={{margin:12}}/>:null}
    </ScrollView>
  </KeyboardAvoidingView>;
}

const s=StyleSheet.create({
  screen:{flex:1,direction:'rtl',backgroundColor:palette.bg,paddingTop:Platform.OS==='android'?4:0},
  header:{paddingHorizontal:18,paddingTop:8,paddingBottom:7,flexDirection:'row',justifyContent:'space-between',alignItems:'center'},
  brand:{fontSize:30,fontWeight:'900',color:palette.green,textAlign:'right'},tagline:{fontSize:11,color:palette.muted,textAlign:'right',marginTop:1},
  logo:{width:52,height:52,borderRadius:18,backgroundColor:'#FFF0DF',borderWidth:1,borderColor:'#F2DDC7',alignItems:'center',justifyContent:'center',overflow:'hidden'},logoImage:{width:48,height:48,resizeMode:'contain'},
  notice:{marginHorizontal:16,padding:10,backgroundColor:'#FFF2E7',borderRadius:10},noticeText:{textAlign:'right',color:'#9B5B2A'},
  hero:{marginHorizontal:14,marginTop:0,marginBottom:5,height:88,paddingHorizontal:11,paddingVertical:7,borderRadius:18,backgroundColor:'#FFF0D9',borderWidth:1,borderColor:'#F3E2CA',overflow:'hidden',justifyContent:'center'},heroArt:{position:'absolute',left:-5,bottom:-3,width:'25%',height:'108%',resizeMode:'contain'},heroContent:{width:'76%',alignSelf:'flex-end'},eyebrow:{color:palette.dark,textAlign:'right',fontSize:9,fontWeight:'900',backgroundColor:'#E3F6F2',overflow:'hidden',paddingHorizontal:8,paddingVertical:3,borderRadius:16,alignSelf:'flex-end'},
  heroTitle:{fontSize:14,lineHeight:19,fontWeight:'900',color:palette.ink,textAlign:'right',marginTop:1},heroSub:{fontSize:10,lineHeight:14,color:palette.muted,textAlign:'right',marginTop:2},
  heroButton:{alignSelf:'flex-end',marginTop:4,backgroundColor:palette.orange,paddingVertical:5,paddingHorizontal:9,borderRadius:9},heroButtonText:{fontSize:10,color:palette.white,fontWeight:'900'},
  listHeader:{paddingHorizontal:20,flexDirection:'row',justifyContent:'space-between',alignItems:'center'},sectionTitle:{fontSize:18,fontWeight:'900',color:palette.ink,textAlign:'right',marginHorizontal:18,marginTop:5},
  muted:{fontSize:11,color:palette.muted,textAlign:'right'},search:{marginHorizontal:14,marginTop:6,marginBottom:4,paddingHorizontal:13,paddingVertical:10,backgroundColor:palette.white,borderColor:palette.line,borderWidth:1,borderRadius:13,color:palette.ink},
  filterPanel:{marginHorizontal:14,marginTop:2,marginBottom:4,paddingHorizontal:10,paddingVertical:6,borderRadius:13,backgroundColor:'#FFFDF9',borderWidth:1,borderColor:'#EEE5DA'},filterHeading:{flexDirection:'row',justifyContent:'space-between',alignItems:'center'},filterLabel:{fontSize:11,fontWeight:'900',color:palette.ink,textAlign:'right',marginBottom:2},filterCaption:{fontSize:9,fontWeight:'800',color:palette.muted,textAlign:'right',marginTop:3,marginBottom:2},resetText:{fontSize:10,color:palette.dark,fontWeight:'800'},filterScroll:{flexDirection:'row',alignItems:'center',gap:5,paddingVertical:2,paddingHorizontal:1},filterRow:{flexDirection:'row',flexWrap:'wrap',justifyContent:'flex-start',gap:6,marginBottom:6},chips:{paddingHorizontal:14,paddingVertical:6,gap:7,alignItems:'center'},chip:{paddingHorizontal:11,paddingVertical:6,borderRadius:18,borderWidth:1,borderColor:'#E6DCCF',backgroundColor:'#FFFFFF',minHeight:29,justifyContent:'center'},
  chipActive:{backgroundColor:'#DDF4EF',borderColor:'#62BFB1'},chipText:{fontSize:11,color:'#4D4A46',fontWeight:'700'},chipTextActive:{color:'#087F76',fontWeight:'900'},
  list:{paddingHorizontal:15,paddingTop:6,paddingBottom:12},adCard:{flexDirection:'row',backgroundColor:palette.white,borderRadius:19,borderWidth:1,borderColor:palette.line,overflow:'hidden',marginBottom:12,minHeight:122,shadowColor:'#342414',shadowOpacity:.05,shadowRadius:9,elevation:2},
  adImage:{width:116,height:122,backgroundColor:'#F4EEE6'},imagePlaceholder:{alignItems:'center',justifyContent:'center'},adInfo:{flex:1,padding:11,justifyContent:'center'},
  metaRow:{flexDirection:'row',justifyContent:'space-between',alignItems:'center'},badge:{color:'#D95E08',backgroundColor:'#FFF0DF',paddingHorizontal:9,paddingVertical:4,borderRadius:8,fontSize:10,fontWeight:'800'},
  badgeFound:{color:palette.green,backgroundColor:palette.mint},badgeSeen:{color:'#98602C',backgroundColor:'#FFF1E3'},adTitle:{fontSize:15,fontWeight:'900',color:palette.ink,textAlign:'right',marginTop:7},
  adDescription:{fontSize:11,color:palette.muted,textAlign:'right',marginTop:4},location:{fontSize:10,color:palette.green,textAlign:'right',marginTop:7},
  empty:{padding:30,alignItems:'center',gap:10},emptyTitle:{fontSize:16,fontWeight:'800',color:palette.ink},
  button:{backgroundColor:palette.green,borderRadius:13,paddingVertical:14,paddingHorizontal:16,alignItems:'center',marginTop:10},buttonSecondary:{backgroundColor:palette.mint,borderWidth:1,borderColor:'#C7DED2'},
  buttonText:{fontSize:13,fontWeight:'900',color:palette.white},bottomNav:{height:72,paddingBottom:Platform.OS==='android'?7:0,borderTopWidth:1,borderColor:palette.line,backgroundColor:palette.white,flexDirection:'row',justifyContent:'space-around',alignItems:'center'},
  navItem:{alignItems:'center',justifyContent:'center',gap:2,flex:1},navIcon:{fontSize:21,color:palette.muted},navLabel:{fontSize:10,color:palette.muted},
  dateOverlay:{flex:1,backgroundColor:'rgba(0,0,0,.45)',justifyContent:'center',padding:24},dateDialog:{backgroundColor:palette.white,borderRadius:20,padding:16},dateTop:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',marginBottom:12},dateArrow:{fontSize:28,color:palette.green,paddingHorizontal:12},dateMonth:{fontSize:16,fontWeight:'900',color:palette.ink},calendarGrid:{flexDirection:'row',flexWrap:'wrap',justifyContent:'flex-start'},weekDay:{width:'14.2857%',textAlign:'center',paddingVertical:8,color:palette.muted,fontWeight:'800'},dayCell:{width:'14.2857%',height:42,alignItems:'center',justifyContent:'center',borderRadius:12},daySelected:{backgroundColor:palette.green},dayText:{fontSize:13,color:palette.ink},daySelectedText:{color:'#fff',fontWeight:'900'},dateCancel:{alignSelf:'center',padding:10,marginTop:8},dateCancelText:{color:palette.dark,fontWeight:'800'},
  help:{fontSize:12,color:palette.muted,textAlign:'right',marginHorizontal:19,marginTop:4,marginBottom:15},form:{paddingHorizontal:17,paddingTop:4,paddingBottom:30},
  label:{fontSize:12,fontWeight:'800',color:palette.ink,textAlign:'right',marginTop:13,marginBottom:7},options:{flexDirection:'row',flexWrap:'wrap',justifyContent:'flex-start',gap:7},
  field:{marginTop:4},input:{backgroundColor:palette.white,borderWidth:1,borderColor:palette.line,borderRadius:12,paddingHorizontal:13,paddingVertical:12,color:palette.ink,fontSize:13,minHeight:46},
  multiline:{minHeight:90,textAlignVertical:'top'},photoRow:{flexDirection:'row',gap:8,alignItems:'center',marginTop:4},photoThumb:{width:66,height:66,borderRadius:10},
  addPhoto:{width:90,height:66,borderRadius:10,borderWidth:1,borderColor:'#B7D7C8',backgroundColor:palette.mint,alignItems:'center',justifyContent:'center'},plus:{fontSize:22,color:palette.green},
  privacy:{fontSize:11,lineHeight:19,color:palette.muted,textAlign:'right',backgroundColor:palette.mint,padding:12,borderRadius:11,marginTop:16},
  detailHeader:{paddingHorizontal:20,paddingVertical:15,flexDirection:'row',justifyContent:'space-between'},back:{fontSize:13,color:palette.green,fontWeight:'800'},detailHeaderTitle:{fontSize:14,fontWeight:'800',color:palette.ink},
  detailContent:{padding:16,paddingBottom:40},detailImage:{width:'100%',height:270,borderRadius:18,backgroundColor:'#E8EEEA'},gallery:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',paddingHorizontal:22},
  galleryArrow:{fontSize:30,color:palette.green},detailBadge:{alignSelf:'flex-end',marginTop:15,backgroundColor:palette.mint,color:palette.green,padding:8,borderRadius:8,fontSize:11,fontWeight:'800'},
  detailTitle:{fontSize:24,fontWeight:'900',color:palette.ink,textAlign:'right',marginTop:10},detailDescription:{fontSize:14,lineHeight:24,color:palette.muted,textAlign:'right',marginTop:8},
  panel:{backgroundColor:palette.white,borderWidth:1,borderColor:palette.line,borderRadius:15,padding:14,marginTop:15},infoRow:{flexDirection:'row',justifyContent:'space-between',paddingVertical:9,borderBottomWidth:1,borderBottomColor:'#F0F2EF'},
  infoValue:{fontSize:12,color:palette.ink,fontWeight:'700',textAlign:'left',flex:1},contactTitle:{fontSize:14,fontWeight:'900',textAlign:'right',color:palette.ink},
  manageRow:{flexDirection:'row',gap:6,justifyContent:'flex-end',marginTop:-3,marginBottom:12}
});
