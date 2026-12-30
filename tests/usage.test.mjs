import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const {emptyBook,cycleStart,account,totals}=vm.runInNewContext(readFileSync('android-demo/network/usage.js','utf8')+';({emptyBook,cycleStart,account,totals})');
const a='a'.repeat(22), b='b'.repeat(22),now=new Date(2026,11,30);
test('first observation and duplicate rows do not inflate totals, reset starts a baseline',()=>{
 const book=emptyBook();
 assert.equal(account(book,[[a,100]],now).fresh.length,0);
 account(book,[[a,200],[a,150]],now);
 const change=account(book,[[a,5],[b,700]],now);
 assert.equal(change.reset,1);assert.equal(change.fresh[0],b);
 account(book,[[a,7]],now);
 assert.equal(totals(book,'2026-12-30','2026-12-30').total,102);
});
test('31st renewal handles leap month and January',()=>{
 assert.equal(cycleStart(new Date(2024,1,29),31),'2024-02-29');
 assert.equal(cycleStart(new Date(2026,0,1),31),'2025-12-31');
});
test('threshold alerts only once per level and restart in next cycle',()=>{
 const book=emptyBook();book.plan=1;
 account(book,[[a,0]],now);
 for(const n of [50,80,90]){
   assert.equal(account(book,[[a,n*1e7]],now).threshold,n);
   assert.equal(account(book,[[a,n*1e7]],now).threshold,0);
 }
 assert.equal(account(book,[[a,1400000000]],new Date(2027,0,1)).threshold,50);
});
test('unknown IDs and invalid counters are excluded, stale days pruned',()=>{
 const book=emptyBook();book.days['2025-05-31']={[a]:10};
 assert.equal(account(book,[['',10],[a,-1],[b,Infinity]],now).skipped,3);
 assert.equal(Object.keys(book.days).length,0);
});
