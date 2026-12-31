// Approved portfolio lanes. Retired registry entries retain their history.
export const retired = ["Vybe", "CashClaw", "Copy Cat Trader", "MetaPoly"] as const;
export const internal = ["AgentOS", "ABC AI OS", "Bright OS", "Mission Control V2"] as const;
export const isRetired = (brand: {name:string; metrics?: Record<string,unknown>}) =>
  (retired as readonly string[]).includes(brand.name) || brand.metrics?.portfolio_archived === true;
export const people = ["Codex","Cowork","Alyssa","Dr. Bright"] as const;
export const media = ["Google Search","Google Maps","Meta","Instagram","TikTok","YouTube","LinkedIn","Email","Instantly","Creator","SEO","App Store","Apple Ads","Google Play","Product Hunt","Pinterest","Community","Upwork","Fiverr"] as const;
export type Medium = typeof media[number];
type Vertical = "clinic"|"program"|"b2b"|"shop"|"app"|"game"|"challenge"|"affiliate";
type Profile = {id:string; name:string; brand:string; vertical:Vertical; channels:Medium[]; pitch:string; cta:string; landing:string; offer:string};
function profile(id:string,name:string,vertical:Vertical,channels:Medium[],pitch:string,cta:string,landing="",brand=name,offer=""):Profile {
  return {id,name,brand,vertical,channels,pitch,cta,landing,offer};
}
export const profiles = [
  profile("clinic","The Holistic Approach","clinic",["Google Search","Google Maps","Instagram","YouTube","Email"],"Get to know a personalized, integrative approach to wellness. Explore services and learn how an initial consultation works.","Explore consultation options","https://holisticdrbright.com/",undefined,"Virtual and in-person consultation options"),
  profile("health","Health Optimization Program","program",["Instagram","Email","YouTube"],"A structured introduction to building consistent everyday wellness habits. Explore the educational program and ask about enrollment.","Explore program","","Health Optimization Program"),
  profile("longevity-program","Longevity Program","program",["YouTube","Instagram","Email"],"Learn about healthy aging and everyday habits in a practical educational masterclass.","Explore enrollment","","Longevity Program"),
  profile("corporate","Corporate Wellness","b2b",["LinkedIn","Instantly","Google Search"],"Bring a practical workplace wellness workshop to your team. Start with a short discovery conversation about your goals.","Request a discovery call","https://holisticdrbright.com/corporate/","Corporate Wellness Program","Workplace wellness workshop"),
  profile("executive","Executive Wellness","b2b",["LinkedIn","Instantly","Creator"],"Explore a private executive wellness overview designed around busy schedules. Discuss the scope in a discovery conversation.","Request an overview","","Corporate Wellness Program","Private executive wellness overview"),
  profile("digital","Bright Digital Solutions","b2b",["Google Search","Instantly","LinkedIn","Upwork","Fiverr"],"See where your business website could make its services easier to find. Request a reviewed, specific website and SEO audit.","Request an audit","https://brightdigitalsolutions.ai/",undefined,"Website and SEO audit"),
  profile("dspiked","D-Spiked","shop",["Instagram","TikTok","Email","Creator"],"Meet D-Spiked. Explore the product information, ingredients and how to make an informed choice.","Explore D-Spiked","https://dspiked.com/",undefined,"Product discovery"),
  profile("holystic","Holystic Solutions","affiliate",["SEO","Email","Instagram"],"Discover a curated collection of products and resources. Review the product information and any affiliate disclosures.","Explore the directory","","Holystic Solutions","Product and affiliate discovery"),
  profile("bright14","Bright 14","challenge",["Instagram","Email"],"Choose one everyday routine and practice it for 14 days. Join free before the enrollment deadline.","Explore Bright 14","","The Holistic Approach","Free 14-day challenge"),
  profile("longevity","AI Longevity Pro","app",["Instagram","YouTube","App Store"],"See the upcoming AI Longevity Pro experience and how it organizes educational wellness information.","Join the waitlist","https://ailongevitypro.app/",undefined,"Beta waitlist"),
  profile("desktop","AI Desktop Pro","app",["YouTube","LinkedIn","Product Hunt"],"Watch a walkthrough of the upcoming desktop workflow. Explore the product preview and join the interest list.","Join the waitlist","https://ailongevitypro.app/desktop","AI Desktop Pro","Desktop preview"),
  profile("vaine","vAIne","app",["Instagram","TikTok","YouTube","Creator","App Store"],"Explore a skincare workflow that helps you organize routines and research product information.","Explore vAIne"),
  profile("petwell","Petwell","app",["Instagram","TikTok","Creator","App Store"],"Keep your dog's routines and care history organized in one place. Explore the Petwell preview.","Explore Petwell"),
  profile("quantum","Quantum Mind","app",["YouTube","Instagram","App Store"],"Explore guided relaxation and wellness content at your own pace.","Explore Quantum Mind"),
  profile("wealth","Wealth OS","app",["YouTube","Email","Google Search"],"See an organized view of financial information and planning workflows. Explore a software demo without promises of investment returns.","Explore Wealth OS"),
  profile("soluna","Soluna","app",["TikTok","Instagram","App Store"],"Make space for reflection and explore the Soluna experience.","Explore Soluna"),
  profile("sprout","Sprout","app",["TikTok","Instagram","Pinterest","App Store"],"Keep plant-care routines organized and see the Sprout experience.","Explore Sprout"),
  profile("wake","Wake Riot","game",["TikTok","YouTube","Creator","App Store"],"Watch original Wake Riot gameplay and explore the next release.","Watch gameplay"),
  profile("tide","TideSlingers","game",["TikTok","YouTube","Creator","App Store"],"See original TideSlingers gameplay and follow the game's progress.","Watch gameplay"),
  profile("pocket","Pocket Grove","game",["YouTube","Instagram","App Store","Email"],"Parents can explore an age-appropriate introduction to money concepts through play. See the parent information and available release.","Explore parent information"),
  profile("sunberry","Sunberry Cove","game",["YouTube","Instagram","App Store","Email"],"Parents can explore a fictional educational gardening and herbal-themed game. See parent information and available release.","Explore parent information")
] as const;
export const getProfile=(id:string)=>profiles.find(p=>p.id===id);
export const funnels:Record<Vertical,readonly [string,string,string,string,string]> = {
 clinic:["Reach","Public page visits","Eligible inquiries","Scheduled consultations","Completed consultations"],
 program:["Reach","Program page visits","Opt-ins","Enrollments started","Paid enrollments"],
 b2b:["Unique companies reached","Landing visits","Qualified inquiries","Discovery calls","Signed paid contracts"],
 shop:["Reach","Store sessions","Cart adds","Checkouts","Paid orders"],
 app:["Reach","Store or product visits","Registrations/downloads","Activated users","New paying users"],
 game:["Reach","Store or preview visits","Downloads","First-session players","New paying players"],
 challenge:["Reach","Launch page visits","Eligible registrations","Participants","Completions"],
 affiliate:["Reach","Directory visits","Affiliate clicks","Attributed orders","Approved commission orders"]
};
// Marketplace discovery and contracting stay inside the platform. No external tracking URLs.
export const isMarketplaceChannel=(channel:string)=>channel==="Upwork"||channel==="Fiverr";
export function isMarketplaceListing(channel:string,raw:string):boolean{
 try{
  const u=new URL(raw);
  if(u.protocol!=="https:"||u.username||u.password||u.port||u.search||u.hash)return false;
  if(channel==="Upwork")return ["upwork.com","www.upwork.com"].includes(u.hostname)&&/^\/services\/product\/[a-z0-9-]+-\d+\/?$/i.test(u.pathname);
  if(channel==="Fiverr")return ["fiverr.com","www.fiverr.com"].includes(u.hostname)&&/^\/[a-z0-9_-]+\/[a-z0-9_-]+\/?$/i.test(u.pathname)&&!/^\/(?:users|categories|search|login|join|account|support|settings|orders|inbox|gigs|business|seller|buyer|pro)\//i.test(u.pathname);
  return false;
 }catch{return false;}
}
export const campaignFunnel=(vertical:Vertical,channel:string):readonly [string,string,string,string,string] =>
 isMarketplaceChannel(channel)?["Listing visitors","Qualified inquiries","Funded orders or contracts","Delivered orders","Paid completed orders"]:funnels[vertical];
export const team = [
 {owner:"Codex",job:"Build and verify landing pages, public tracking links, aggregate event instrumentation, conversion QA and creative drafts."},
 {owner:"Cowork",job:"Research positioning, competitors, audience questions and evidence; draft one campaign test at a time."},
 {owner:"Alyssa",job:"Manage reviewed creator candidates, approved content calendars, tracking links and manual follow-up; report actual outcomes."},
 {owner:"Dr. Bright",job:"Approve messaging, rates, permissions, creative, destinations and any advertising budget before external action."}
] as const;
export function lifecycle(v:Vertical):string[] {
  if(v==="b2b")return ["Review qualified inquiry","Discovery overview","Scope and approved proposal","Owner-reviewed follow-up"];
  if(v==="shop"||v==="affiliate")return ["Opt-in product education","Product comparison","Checkout or affiliate handoff","Post-purchase support"];
  if(v==="app"||v==="game")return ["Waitlist or store preview","First-session guide","Activation check","Trial or paid offer","Retention review"];
  return ["Permission-based welcome","Educational lesson","Service/program overview","Human-reviewed next step"];
}
export const integrations = [
 ["OpenSEO / GA4 / GSC","Verified connection; D-Spiked GA4 conflicting property held"],
 ["Metricool / GBP / Meta","Verified mixed brand; separate source identities"],
 ["GoHighLevel","Aggregate only; no clinical data"],
 ["Shopify","D-Spiked sales verified; sessions conflict"],
 ["Stripe","Approved aggregate only; verify gap-filled values"],
 ["Apollo / Sellbird / Instantly","Review only; existing campaign restrictions"],
 ["Upwork / Fiverr","Separate authorized team access and manual verified aggregates; no automated bidding, paid credits, off-platform diversion or live listing without approval"],
 ["Google Ads / TikTok Ads / LinkedIn Ads","Authorization and account scope required"],
 ["Apple Ads / Merchant Center","Authorization and eligibility required"],
 ["Apple App Store Connect / Google Play","Read-only API or approved aggregate export required"],
 ["Product analytics / creator tracking","Verify event scope and attribution before importing"]
] as const;
