const OPEN_PO_STATUSES=new Set(["approved","sent","partially_received"]);
const finiteNonNegative=value=>{const n=Number(value);return Number.isFinite(n)&&n>0?n:0;};
const key=(productId,locationId)=>String(productId??"")+"::"+String(locationId??"");
export function applyOpenPurchaseOrderCoverage(recommendations,orders,orderItems){
 const openOrders=new Map();
 for(const order of Array.isArray(orders)?orders:[]){
  if(!order?.id||!OPEN_PO_STATUSES.has(String(order.status||"")))continue;
  openOrders.set(String(order.id),order);
 }
 const commitments=new Map();
 for(const line of Array.isArray(orderItems)?orderItems:[]){
  const order=openOrders.get(String(line?.purchase_order_id??""));
  if(!order||!line?.product_id)continue;
  const ordered=finiteNonNegative(line.ordered_quantity);
  const received=Math.min(ordered,finiteNonNegative(line.received_quantity));
  const outstanding=Math.max(0,ordered-received);
  if(!outstanding)continue;
  const k=key(line.product_id,order.location_id);
  commitments.set(k,(commitments.get(k)||0)+outstanding);
 }
 return (Array.isArray(recommendations)?recommendations:[]).map(item=>{
  const openQuantity=commitments.get(key(item?.product_id,item?.location_id))||0;
  const suggested=finiteNonNegative(item?.suggested_quantity);
  const net=Math.max(0,suggested-openQuantity);
  return {...item,open_po_quantity:openQuantity,net_suggested_quantity:net,
   reorder_covered:net===0&&suggested>0};
 });
}
