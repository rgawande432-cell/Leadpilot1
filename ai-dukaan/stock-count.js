export function buildStockCountPreview({grossQuantity=0,quarantinedQuantity=0,lots=[],selectedLotId="",countedQuantity=0}={}){
 const gross=Number(grossQuantity),quarantined=Number(quarantinedQuantity),counted=Number(countedQuantity);
 if(!Number.isFinite(gross)||!Number.isFinite(quarantined)||!Number.isFinite(counted)||gross<0||quarantined<0||counted<0||quarantined>gross)throw new Error("Invalid stock-count snapshot");
 const tracked=Array.isArray(lots)&&lots.length>0;
 const fefo=tracked?lots.reduce((sum,lot)=>sum+(String(lot.expires_on)>=new Date().toISOString().slice(0,10)?Math.max(0,Number(lot.remaining_quantity)||0):0),0):Math.max(0,gross-quarantined);
 if(tracked&&!selectedLotId)throw new Error("Select one exact expiry lot before counting tracked stock");
 const lot=tracked?lots.find(item=>item.id===selectedLotId):null;
 if(tracked&&!lot)throw new Error("Selected expiry lot is not in this product and location");
 const current=lot?Number(lot.remaining_quantity):gross-quarantined;
 const variance=Number((counted-current).toFixed(3));
 return {grossQuantity:gross,quarantinedQuantity:quarantined,saleableQuantity:Math.max(0,gross-quarantined),fefoSaleableQuantity:fefo,
  tracked,lotId:lot?.id||null,lotCode:lot?.lot_code||null,lotExpiry:lot?.expires_on||null,
  currentCountBasis:current,countedQuantity:counted,variance,
  saleableAfter:Math.max(0,gross-quarantined+variance),grossAfter:gross+variance};
}
