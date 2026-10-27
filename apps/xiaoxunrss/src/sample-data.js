export const subscriptions = [
  { key: "all", title: "加载更多" },
  {
    key: "create",
    title: "工作与创造",
    children: [
      { key: "product", title: "产品手记" },
      { key: "engineering", title: "开发周刊" },
      { key: "design", title: "设计观察" },
    ],
  },
  {
    key: "life",
    title: "日常与灵感",
    children: [
      { key: "slow", title: "慢生活笔记" },
      { key: "reading", title: "阅读收藏" },
    ],
  },
];

export const articles = [
  {
    id: "quiet-reader",
    source: "product",
    title: "给信息留一点空白，让阅读重新变得轻松",
    author: "小讯编辑部",
    date: "今天 09:30",
    duration: "5 分钟阅读",
    summary: "不必追上所有更新。一个安静的阅读空间，从自己选择信息来源开始。",
    content: `<p data-n="reading-introduction">每天打开屏幕，我们都会遇到比昨天更多的信息。真正稀缺的，也许不是内容，而是一段<strong data-n="reading-emphasis">不被打断的阅读时间</strong>。</p>
      <h2 data-n="reading-intention-heading">把选择权交还给自己</h2>
      <p data-n="reading-intention">RSS 的吸引力很简单：关注你信任的人和网站，按照自己的节奏阅读。没有必须点开的推荐，也没有需要追赶的热榜。</p>
      <blockquote data-n="reading-quote">订阅是一份慢慢积累的阅读清单，而不是另一张需要清零的待办列表。</blockquote>
      <h2 data-n="reading-layout-heading">一个阅读空间，三种节奏</h2>
      <p data-n="reading-layout-introduction">我们把小讯分成三个区域，让从发现到阅读的过程更自然：</p>
      <ul data-n="reading-layout-list">
        <li data-n="reading-source-item"><strong data-n="reading-source-emphasis">订阅源</strong>：按主题整理来源，找到此刻想读的内容。</li>
        <li data-n="reading-list-item"><strong data-n="reading-list-emphasis">文章列表</strong>：先看标题与摘要，再决定把时间留给哪篇文章。</li>
        <li data-n="reading-detail-item"><strong data-n="reading-detail-emphasis">文章详情</strong>：让文字成为主角，保留标题、引用和列表的层次。</li>
      </ul>
      <h2 data-n="reading-practice-heading">少一点，也可以很好</h2>
      <p data-n="reading-practice">从几个你喜欢的订阅源开始。偶尔整理目录，允许自己跳过一些文章。读到有意思的地方，停下来想一想，比读完所有内容更有价值。</p>
      <p data-n="reading-ending">希望小讯能成为这样的地方：打开时有期待，读完后有收获，离开时不觉得被催促。</p>`,
  },
  {
    id: "small-software",
    source: "engineering",
    title: "小软件的快乐：先把一件事做好",
    author: "开发周刊",
    date: "今天 08:45",
    duration: "4 分钟阅读",
    summary:
      "清晰的边界、可理解的状态，以及愿意删掉的功能，是小工具最珍贵的部分。",
    content: `<p data-n="software-introduction">一个工具的价值，不一定来自它拥有多少功能。有时，只要把每天重复的一件小事处理好，就足够让人留下它。</p><h2 data-n="software-state-heading">让状态有一个明确的归属</h2><p data-n="software-state">把数据和行为放在 Model 中，让 View 只负责呈现，下一次修改交互时就更容易找到入口。</p><pre data-n="software-code"><code data-n="software-code-content">const model = ApplicationModel();\nrender(ApplicationView(model));</code></pre><h2 data-n="software-boundary-heading">保持边界清晰</h2><ul data-n="software-boundary-list"><li data-n="software-boundary-data">一份数据来源。</li><li data-n="software-boundary-action">一个明确的操作入口。</li><li data-n="software-boundary-feedback">一段能验证的用户反馈。</li></ul><p data-n="software-ending">先让核心流程完整，再决定是否需要更多功能。</p>`,
  },
  {
    id: "comfortable-type",
    source: "design",
    title: "舒服的长文排版，藏在这些细节里",
    author: "设计观察",
    date: "昨天 18:20",
    duration: "3 分钟阅读",
    summary: "行长、行距、段落和对比度，一起决定了读者愿意在页面上停留多久。",
    content: `<p data-n="typography-introduction">排版最好的状态，是让人忘记排版的存在。阅读长文时，稳定的节奏往往比醒目的装饰更重要。</p><h2 data-n="typography-line-heading">先确定一行的长度</h2><p data-n="typography-line">过长的行会让目光在换行时迷失，过短的行又会打断句子。为正文保留适度的最大宽度，再给左右留一些空间。</p><h2 data-n="typography-space-heading">让段落有呼吸的空间</h2><blockquote data-n="typography-quote">留白不是没有设计，而是在告诉读者：这里可以停一下。</blockquote><p data-n="typography-ending">用清晰的标题建立结构，用适度的行距连接句子。最后，在真实窗口大小下读一遍自己的文章。</p>`,
  },
  {
    id: "walk-without-phone",
    source: "slow",
    title: "不带耳机出门，听见城市的另一面",
    author: "慢生活笔记",
    date: "昨天 16:10",
    duration: "4 分钟阅读",
    summary: "换一条回家的路，给自己二十分钟没有输入的时间。",
    content: `<p data-n="walk-introduction">平时走得很熟的路，在没有耳机的那一天变得有点陌生。树叶、脚步和街角的招呼声，原来一直都在。</p><h2 data-n="walk-observation-heading">一次小小的观察</h2><p data-n="walk-observation">不用刻意记录，也不必要求自己获得什么灵感。只是留意今天的光、店门口的花，或是一只正在晒太阳的猫。</p><blockquote data-n="walk-quote">有时，放下输入，才有机会听见自己的想法。</blockquote><p data-n="walk-ending">下一次出门时，不妨给自己留一段这样的路。</p>`,
  },
  {
    id: "native-boundaries",
    source: "engineering",
    title: "同一份界面，如何走向不同的平台",
    author: "开发周刊",
    date: "周日 14:00",
    duration: "6 分钟阅读",
    summary: "共享组件形状，把窗口、文本绘制与输入交互交给各自的平台实现。",
    content: `<p data-n="platform-introduction">跨平台不意味着抹平所有差异。相同的阅读流程，可以在浏览器、macOS 和 Windows 上拥有适合各自环境的实现。</p><h2 data-n="platform-shared-heading">把共同的部分放在一起</h2><p data-n="platform-shared">订阅树的展开、当前文章的选择、正文内容，属于共享的业务逻辑。窗口大小、文本绘制和原生输入，则交给宿主。</p><pre data-n="platform-code"><code data-n="platform-code-content">Model → View → Primitive → Host</code></pre><p data-n="platform-ending">边界越明确，维护一份体验时需要顾虑的细节就越少。</p>`,
  },
  {
    id: "collect-sources",
    source: "product",
    title: "比收藏文章更重要的，是找到好来源",
    author: "产品手记",
    date: "周六 10:15",
    duration: "3 分钟阅读",
    summary: "一篇好文章让人受益，一个持续写作的好来源则会慢慢改变阅读习惯。",
    content: `<p data-n="sources-introduction">当你连续喜欢同一个作者的几篇文章时，也许可以不再等待别人转发，而是直接订阅他的更新。</p><h2 data-n="sources-organize-heading">目录是写给自己的提示</h2><p data-n="sources-organize">按照自己理解内容的方式组织订阅：正在研究的问题、长期关注的主题，或者纯粹让你感到愉快的东西。</p><ul data-n="sources-list"><li data-n="sources-list-small">从小清单开始。</li><li data-n="sources-list-organize">只在需要时整理。</li><li data-n="sources-list-leave">给新发现留出位置。</li></ul>`,
  },
];
