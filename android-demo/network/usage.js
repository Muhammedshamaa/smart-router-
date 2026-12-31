// In-memory accounting until the user explicitly enables the encrypted home journal.
function emptyBook(){
  return {version:1,plan:0,renew:1,known:{},days:{},aliases:{},seen:false,cycle:'',warned:0,resets:0};
}
function dateKey(d){
  return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
}
function cycleStart(date,renew){
  const boundary=m=>new Date(date.getFullYear(),m,Math.min(renew,new Date(date.getFullYear(),m+1,0).getDate()));
  const now=boundary(date.getMonth());
  return dateKey(date < now ? boundary(date.getMonth()-1) : now);
}
function totals(book,start,end){
  const devices={};
  let total=0;
  for(const [day,rows] of Object.entries(book.days)){
    if(day<start || day>end)continue;
    for(const [id,n] of Object.entries(rows)){
      total+=n;devices[id]=(devices[id]||0)+n;
    }
  }
  return {total,devices};
}
function account(book,values,date){
  const today=dateKey(date),cutoff=new Date(date);
  cutoff.setDate(date.getDate()-92);
  const start=dateKey(cutoff);
  for(const key of Object.keys(book.days))if(key<start)delete book.days[key];
  for(const [key,item] of Object.entries(book.known))if(item.day<start){
    delete book.known[key];delete book.aliases[key];
  }
  const events={fresh:[],reset:0,threshold:0,skipped:0};
  const unique=new Map();
  for(const [id,count] of values){
    if(typeof id!=='string'||!/^[a-zA-Z0-9_-]{22}$/.test(id)||!Number.isSafeInteger(count)||count<0){events.skipped++;continue}
    unique.set(id,Math.max(count,unique.get(id)||0));
  }
  for(const [id,count] of unique){
    const old=book.known[id];
    if(!old){
      if(Object.keys(book.known).length>=128){events.skipped++;continue}
      if(book.seen)events.fresh.push(id);
    }else{
      // A counter decrease starts a new baseline. Never interpret it as a rollover.
      if(count<old.count){events.reset++;book.resets++}
      else if(count>old.count){
        const rows=book.days[today]||(book.days[today]={});
        rows[id]=(rows[id]||0)+count-old.count;
      }
    }
    book.known[id]={count,day:today};
  }
  if(unique.size)book.seen=true;
  const cycle=cycleStart(date,book.renew);
  if(book.cycle!==cycle){book.cycle=cycle;book.warned=0}
  if(book.plan>0){
    const pct=totals(book,cycle,today).total/(book.plan*1e9)*100;
    for(const n of [50,80,90])if(pct>=n && book.warned<n){book.warned=n;events.threshold=n}
  }
  return events;
}
