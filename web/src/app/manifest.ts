import type { MetadataRoute } from "next";
export default function manifest():MetadataRoute.Manifest{return{name:"狮城升学指南",short_name:"狮城升学",description:"新加坡学校与升学数据平台",start_url:"/",display:"standalone",background_color:"#fcfaf5",theme_color:"#173e32",lang:"zh-SG",icons:[{src:"/assets/brand-mark.png",sizes:"256x256",type:"image/png"}]}}
