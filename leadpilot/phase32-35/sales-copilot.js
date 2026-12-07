(function(root){
  "use strict";
  function clean(value,max){
    return String(value==null?"":value).replace(/[\\u0000-\\u001f\\u007f]/g," ").replace(/\\s+/g," ").trim().slice(0,max||500);
  }
  function buildLeadReplyDraft(input){
    const data=input&&typeof input==="object"?input:{};
    const business=clean(data.businessName,100)||"our business";
    const name=clean(data.leadName,80);
    const message=clean(data.message,500);
    const greeting=name?("Hi "+name+","):"Hello,";
    const lang=String(data.language||"en").toLowerCase();
    if(lang==="hi"){
      return greeting+" "+business+" se sampark karne ke liye dhanyavaad. Humein aapki enquiry mil gayi hai"+(message?' (“'+message+'”)':"")+". Kripya apni zaroorat aur preferred location share karein, taaki hum sahi jaankari ke saath jawab de saken. Hum details check karke aapse sampark karenge. — "+business;
    }
    if(lang==="mr"){
      return greeting+" "+business+" shi sampark kelyabaddal dhanyavaad. Aamhala tumchi enquiry milali aahe"+(message?' (“'+message+'”)':"")+". Krupaya tumchi garaj ani preferred location kalva, mhanje amhi yogya mahiti deu shaku. Amhi details tapasoon tumchyashi sampark karu. — "+business;
    }
    return greeting+" Thank you for contacting "+business+"."+(message?" We received your enquiry: “"+message+"”.":" We have received your enquiry.")+" Could you share your preferred location and any specific requirements so we can respond accurately? We’ll review the details and get back to you. — "+business;
  }
  root.UrbanLeadsSalesCopilot={buildLeadReplyDraft:buildLeadReplyDraft};
})(typeof window!=="undefined"?window:globalThis);
