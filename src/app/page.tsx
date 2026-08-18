import type { Metadata } from "next";
import { HomePlanner } from "@/components/home-planner";
import { JsonLd } from "@/components/json-ld";
import { getSchools } from "@/lib/api";

export const metadata: Metadata = {
  title: "狮城升学指南｜从今天，到孩子的下一站",
  description: "公开查询新加坡学校、比较 P1/PSLE/DSA/AEIS 与 Poly/大学路径，再决定是否建立家庭升学规划。",
  alternates: { canonical: "/" },
};

const faq = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: [
    { "@type": "Question", name: "如何选择新加坡小学？", acceptedAnswer: { "@type": "Answer", text: "先根据身份确认 P1 Registration 或国际生入学路径，再比较住家距离、历年各阶段申请人数、学校课程与 CCA。" } },
    { "@type": "Question", name: "中学 DSA 应该看什么？", acceptedAnswer: { "@type": "Answer", text: "除成绩和奖项外，还应核对学校当年 DSA 项目、选拔方式、孩子长期兴趣，以及录取后的持续参与要求。" } },
    { "@type": "Question", name: "大学 IGP 是保证录取的截分点吗？", acceptedAnswer: { "@type": "Answer", text: "不是。IGP 是往年录取成绩分布的参考，不代表当年保证录取；专业名额、面试和综合评估也会影响结果。" } },
  ],
};

export default async function Home() {
  const [primary, secondary, polytechnic, university] = await Promise.all([
    getSchools({ level: "primary", limit: 3 }),
    getSchools({ level: "secondary", limit: 3 }),
    getSchools({ level: "polytechnic", limit: 3 }),
    getSchools({ level: "university", limit: 3 }),
  ]);
  return <><JsonLd data={faq} /><HomePlanner schoolsByStage={{primary, secondary, polytechnic, university}} /><section className="container" style={{paddingTop: 58}}>
    <p className="eyebrow">按阶段规划 · 持续更新</p>
    <h2 className="section-title">从学校资料到家庭决策</h2>
    <p className="muted" style={{maxWidth: 820,lineHeight:1.85}}>平台整合学校基本资料、P1、COP、CCA 和大学 IGP，并按年份和分数量尺呈现。P1 需求趋势、PSLE COP 与大学 IGP 的含义不同，应结合孩子情况分别阅读。</p>
    <section aria-labelledby="home-faq" style={{paddingBlock: 42}}>
      <p className="eyebrow">常见问题</p>
      <h2 id="home-faq" className="section-title">新加坡升学规划快速解答</h2>
      {faq.mainEntity.map((item) => <details key={item.name} style={{maxWidth: 860}}><summary>{item.name}</summary><p>{item.acceptedAnswer.text}</p></details>)}
    </section>
  </section></>;
}
