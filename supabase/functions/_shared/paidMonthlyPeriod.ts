/** A month paid after effective access ended starts on paidAt, not the overdue invoice date. */
export function monthAfter(start: string): string {
 const d=new Date(start); if(!Number.isFinite(d.getTime())) throw new Error("paid_cycle_date_missing");
 const day=d.getUTCDate(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth()+1);
 const last=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate(); d.setUTCDate(Math.min(day,last)); return d.toISOString();
}
export function paidMonthlyPeriod(paidAt: string, cycleStart?: string|null, accessUntil?: number|null) {
 const paid=Date.parse(paidAt); if(!Number.isFinite(paid)) throw new Error("paid_cycle_date_missing");
 const cycle=Date.parse(cycleStart??"");
 const start=Number.isFinite(cycle)&&accessUntil!=null&&paid<=accessUntil ? new Date(cycle).toISOString() : new Date(paid).toISOString();
 return {start,end:monthAfter(start)};
}
