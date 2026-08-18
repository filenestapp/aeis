import Link from "next/link";
export default function NotFound(){return <div className="container content-page"><header className="page-hero"><p className="eyebrow">404</p><h1>没有找到这个页面</h1><p>页面可能已移动，或学校名称发生了变化。</p></header><Link className="header-cta" href="/schools">返回学校资料库</Link></div>}
