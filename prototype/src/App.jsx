import { useMemo, useState } from "react";
import {
  ArrowRight,
  BookOpen,
  Buildings,
  CalendarBlank,
  CaretDown,
  CheckCircle,
  Compass,
  CurrencyDollar,
  GraduationCap,
  Heart,
  HouseLine,
  Info,
  LockSimple,
  MapPin,
  Medal,
  Path,
  ShieldCheck,
  Student,
  Target,
  TrendUp,
  UsersThree,
} from "@phosphor-icons/react";
import { Line, LineChart, ResponsiveContainer } from "recharts";

const stages = {
  primary: {
    label: "小学",
    subtitle: "P1 · 国际生 · AEIS",
    icon: BookOpen,
    personas: [
      { id: "local", label: "本地家庭 · P1 报名", icon: UsersThree },
      { id: "international", label: "国际家庭 · 小一入学", icon: Compass },
      { id: "aeis", label: "准备 AEIS", icon: Student },
    ],
  },
  secondary: {
    label: "中学",
    subtitle: "COP · DSA · CCA",
    icon: Buildings,
    personas: [
      { id: "posting", label: "S1 Posting", icon: Target },
      { id: "dsa", label: "准备 DSA", icon: Medal },
      { id: "aeis", label: "国际生 · AEIS", icon: Student },
    ],
  },
  poly: {
    label: "Poly",
    subtitle: "专业 · 学费 · 升学",
    icon: GraduationCap,
    personas: [
      { id: "jae", label: "JAE · O-Level", icon: TrendUp },
      { id: "eae", label: "准备 EAE", icon: Medal },
      { id: "pathway", label: "未来升学规划", icon: Path },
    ],
  },
  university: {
    label: "大学",
    subtitle: "IGP · 专业 · 学费 · 就业",
    icon: Student,
    personas: [
      { id: "local", label: "本地本科申请", icon: HouseLine },
      { id: "international", label: "国际学生申请", icon: Compass },
      { id: "poly", label: "Poly 升大学", icon: Path },
    ],
  },
};

const primarySchools = [
  { name: "Ai Tong School", meta: "小学（政府辅助）", distance: "1.2 km", level: "高", data: [2, 3, 2, 4, 6], pin: "1" },
  { name: "Marymount Convent School", meta: "小学（政府辅助）", distance: "1.8 km", level: "中", data: [4, 5, 3, 2, 4], pin: "2" },
  { name: "CHIJ Primary (Toa Payoh)", meta: "小学（政府辅助）", distance: "2.6 km", level: "中", data: [3, 3, 4, 4, 5], pin: "3" },
];

const secondaryResults = [
  { name: "Catholic High School", meta: "PSLE AL 7 · IP / G3", distance: "DSA: 篮球", level: "很匹配", pin: "1" },
  { name: "Cedar Girls’ Secondary", meta: "PSLE AL 7 · IP / G3", distance: "DSA: 艺术", level: "匹配", pin: "2" },
  { name: "Beatty Secondary School", meta: "PSLE AL 16 · G3", distance: "DSA: 排球", level: "可考虑", pin: "3" },
];

const polyResults = [
  { name: "Ngee Ann Polytechnic", meta: "Information Technology", distance: "学费约 S$3,100/年", level: "可衔接 CS 本科", pin: "1" },
  { name: "Singapore Polytechnic", meta: "Common ICT Programme", distance: "学费约 S$3,100/年", level: "课程匹配", pin: "2" },
  { name: "Nanyang Polytechnic", meta: "Applied AI & Analytics", distance: "学费约 S$3,100/年", level: "就业面广", pin: "3" },
];

const universityResults = [
  { name: "NUS", meta: "Computing · IGP AAA/A", distance: "本地学费约 S$8,250/年", level: "研究 / 就业", pin: "1" },
  { name: "NTU", meta: "Computer Science · IGP AAA/B", distance: "本地学费约 S$8,250/年", level: "工程优势", pin: "2" },
  { name: "SMU", meta: "Computing & Law · IGP ABB/B", distance: "本地学费约 S$11,500/年", level: "商业交叉", pin: "3" },
];

function StageCard({ id, selected, onClick }) {
  const stage = stages[id];
  const Icon = stage.icon;
  return (
    <button className={`stage-card ${selected ? "selected" : ""}`} onClick={onClick} aria-pressed={selected}>
      <Icon size={31} weight={selected ? "duotone" : "regular"} />
      <strong>{stage.label}</strong>
      <span>{stage.subtitle}</span>
    </button>
  );
}

function PersonaButton({ item, selected, onClick }) {
  const Icon = item.icon;
  return (
    <button className={`persona ${selected ? "selected" : ""}`} onClick={onClick} aria-pressed={selected}>
      <Icon size={24} weight={selected ? "fill" : "regular"} />
      <span>{item.label}</span>
      {selected && <CheckCircle className="persona-check" size={21} weight="fill" />}
    </button>
  );
}

function PlannerFields({ stage, persona, postcode, setPostcode }) {
  if (stage === "primary") {
    if (persona === "aeis") {
      return <><Field label="孩子目前年级" value="Primary 4" /><Field label="计划考试年份" value="2026 AEIS" calendar /></>;
    }
    if (persona === "international") {
      return <><Field label="目前居住地区" value="Bishan" pin /><Field label="计划入学年份" value="2027 (P1)" calendar /></>;
    }
    return <><Field label="住家邮区（6 位数字）" value={postcode} onChange={setPostcode} pin input /><Field label="计划入读年份" value="2027 (P1)" calendar /></>;
  }
  if (stage === "secondary") {
    return <><Field label={persona === "dsa" ? "孩子的强项" : "预估 PSLE AL"} value={persona === "dsa" ? "体育 · 篮球" : "10"} /><Field label="偏好地区" value="Bishan / Toa Payoh" pin /></>;
  }
  if (stage === "poly") {
    return <><Field label="感兴趣的专业" value="Computing & AI" /><Field label="预计 O-Level ELR2B2" value="10" /></>;
  }
  return <><Field label="感兴趣的专业" value="Computer Science" /><Field label="申请资格" value={persona === "poly" ? "Poly GPA 3.80" : "Singapore A-Level"} /></>;
}

function Field({ label, value, onChange, input, pin, calendar }) {
  return (
    <label className="field">
      <span>{label}</span>
      <div className="field-control">
        {pin && <MapPin size={19} />}
        {calendar && <CalendarBlank size={19} />}
        {input ? <input value={value} maxLength={6} inputMode="numeric" onChange={(e) => onChange(e.target.value.replace(/\D/g, ""))} /> : <strong>{value}</strong>}
        {!input && <CaretDown size={17} />}
      </div>
    </label>
  );
}

function ResultRow({ item, stage, saved, onSave }) {
  return (
    <div className="result-row">
      <span className="rank">{item.pin}</span>
      <div className="school-copy"><strong>{item.name}</strong><span>{item.meta}</span></div>
      <div className="distance"><MapPin size={17} weight="fill" /><strong>{item.distance}</strong></div>
      <div className="fit"><span>{stage === "primary" ? "需求趋势" : "规划提示"}</span><strong>{item.level}</strong></div>
      {stage === "primary" && <div className="spark"><ResponsiveContainer width="100%" height={34}><LineChart data={item.data.map((v) => ({ v }))}><Line type="monotone" dataKey="v" stroke="#08634e" strokeWidth={2} dot={false} /></LineChart></ResponsiveContainer></div>}
      <button className={`save ${saved ? "active" : ""}`} onClick={onSave} aria-label={`${saved ? "取消收藏" : "收藏"} ${item.name}`}><Heart size={23} weight={saved ? "fill" : "regular"} /></button>
    </div>
  );
}

function ResultsPanel({ stage, postcode, saved, setSaved, generated }) {
  const results = stage === "primary" ? primarySchools : stage === "secondary" ? secondaryResults : stage === "poly" ? polyResults : universityResults;
  const headings = {
    primary: `为您预览：靠近 ${postcode || "560123"} 的小学概览（2027 P1）`,
    secondary: "中学匹配预览：综合 COP、DSA 与 CCA",
    poly: "Poly 课程预览：专业、学费与升学衔接",
    university: "大学课程预览：IGP、学费与未来路径",
  };
  return (
    <section className={`results-panel ${generated ? "generated" : ""}`} aria-live="polite">
      <div className="results-heading"><Target size={21} weight="duotone" /><strong>{headings[stage]}</strong>{generated && <span>已按您的选择更新</span>}</div>
      {stage === "primary" ? (
        <div className="map-wrap">
          <img src="/assets/singapore-map.png" alt="新加坡中部地区地图" />
          <div className="range range-one" /><div className="range range-two" />
          <div className="home-pin"><HouseLine size={21} weight="fill" /><span>{postcode || "560123"}</span></div>
          <span className="school-pin p1">1</span><span className="school-pin p2">2</span><span className="school-pin p3">3</span>
        </div>
      ) : (
        <div className={`context-visual ${stage}`}>
          {stage === "secondary" && <><Medal size={42} weight="duotone" /><div><strong>DSA 不只看奖项</strong><span>结合项目、校队需求与孩子长期兴趣一起判断。</span></div></>}
          {stage === "poly" && <><Path size={42} weight="duotone" /><div><strong>先看专业，再看学校</strong><span>比较课程模块、实习、学费与本科衔接路径。</span></div></>}
          {stage === "university" && <><CurrencyDollar size={42} weight="duotone" /><div><strong>录取之外，也计算总成本</strong><span>IGP 仅作参考，同时查看学费、就业与深造方向。</span></div></>}
        </div>
      )}
      <div className="result-labels"><span>学校 / 课程</span><span>{stage === "primary" ? "距离" : "关键信息"}</span><span>{stage === "primary" ? "2027 P1" : "匹配"}</span><span>收藏</span></div>
      <div className="result-list">
        {results.map((item) => <ResultRow key={item.name} item={item} stage={stage} saved={saved.includes(item.name)} onSave={() => setSaved((current) => current.includes(item.name) ? current.filter((name) => name !== item.name) : [...current, item.name])} />)}
      </div>
      <p className="disclaimer"><Info size={15} />数据用于规划参考，不代表录取保证；请以学校及 MOE 当年公布为准。</p>
    </section>
  );
}

export function App() {
  const [stage, setStage] = useState("primary");
  const [persona, setPersona] = useState("local");
  const [postcode, setPostcode] = useState("560123");
  const [saved, setSaved] = useState([]);
  const [generated, setGenerated] = useState(false);
  const stageData = stages[stage];
  const plannerNote = useMemo(() => ({
    primary: "结合居住区、身份与历年 P1 需求，生成更清晰的报名规划。",
    secondary: "结合 PSLE COP、DSA 项目和 CCA，找到适合孩子发展的中学。",
    poly: "从专业内容、学费与本科衔接出发，比较 Poly 课程。",
    university: "综合 IGP、专业、学费、就业与深造，规划大学选择。",
  })[stage], [stage]);

  function changeStage(next) {
    setStage(next);
    setPersona(stages[next].personas[0].id);
    setGenerated(false);
  }

  return (
    <div className="app-shell">
      <header>
        <a className="brand" href="#top"><img src="/assets/brand-mark.png" alt="" /><div><strong>狮城升学指南</strong><span>看清路径 · 做对选择 · 走好每一步</span></div></a>
        <nav><a href="#planner">找学校</a><a href="#results">比较</a><a href="#stages">升学路径</a><a href="#sources">数据说明</a></nav>
        <div className="updated"><CalendarBlank size={18} />数据更新：2026-07-12</div>
      </header>

      <main id="top">
        <section className="hero">
          <div><h1>从孩子的阶段出发，<em>找到下一步</em></h1><p>根据孩子当前阶段和您的情况，提供更合适的学校与升学建议。</p></div>
          <img src="/assets/family-journey.png" alt="一家人共同规划孩子的升学路径" />
        </section>

        <div className="workspace">
          <section className="planner" id="planner">
            <div className="step-title"><span>1</span><h2>孩子目前在哪个阶段？</h2></div>
            <div className="stage-grid" id="stages">{Object.keys(stages).map((id) => <StageCard key={id} id={id} selected={stage === id} onClick={() => changeStage(id)} />)}</div>

            <div className="step-title second"><span>2</span><h2>您的情况</h2></div>
            <div className="persona-grid">{stageData.personas.map((item) => <PersonaButton key={item.id} item={item} selected={persona === item.id} onClick={() => { setPersona(item.id); setGenerated(false); }} />)}</div>

            <div className="planner-form">
              <div className="form-intro"><UsersThree size={24} weight="duotone" /><div><strong>为您生成{stageData.label}阶段规划</strong><span>{plannerNote}</span></div></div>
              <div className="fields"><PlannerFields stage={stage} persona={persona} postcode={postcode} setPostcode={setPostcode} /></div>
              <button className="primary-cta" onClick={() => setGenerated(true)} disabled={stage === "primary" && persona === "local" && postcode.length !== 6}>
                {generated ? "规划已更新" : "开始规划"}{generated ? <CheckCircle size={23} weight="fill" /> : <ArrowRight size={23} />}
              </button>
              <p><LockSimple size={15} />所有查询仅用于本次规划，不会公开或分享您的信息。</p>
            </div>
          </section>

          <div id="results"><ResultsPanel stage={stage} postcode={postcode} saved={saved} setSaved={setSaved} generated={generated} /></div>
        </div>

        <footer id="sources">
          <div><ShieldCheck size={30} /><span><strong>官方资料为据</strong>数据来自 MOE 及学校公开资料</span></div>
          <div><LockSimple size={30} /><span><strong>信息仅用于规划</strong>尊重隐私，仅提供教育建议</span></div>
          <div><Heart size={30} /><span><strong>持续维护与更新</strong>帮助家庭做出更安心的选择</span></div>
        </footer>
      </main>
    </div>
  );
}
