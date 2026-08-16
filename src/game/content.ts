import type { Persona, Probe, Task } from './types';

export interface PersonaResponseVariants {
  intro: readonly string[];
  probe: readonly string[];
  question: readonly string[];
  task: readonly string[];
  vote: readonly string[];
}

export const personas: readonly Persona[] = [
  {
    id: 'ai_shekong', name: '社恐宅人', description: '慢热的宅家观察派，熟了以后会抛出冷知识。',
    tags: ['quiet', 'detail'], baseDisguiseStrength: 7.5,
    voteBias: { suspicionWeight: 0.8, humanBias: 0.2, tagWeights: { social: 0.8, scripted: 1.1 } },
  },
  {
    id: 'ai_xuebajuan', name: '学霸卷王', description: '把每件小事都当成可优化项目的高效行动派。',
    tags: ['methodical', 'competitive'], baseDisguiseStrength: 8,
    voteBias: { suspicionWeight: 1.25, humanBias: -0.2, tagWeights: { scripted: 1.4, cautious: 0.4 } },
  },
  {
    id: 'ai_laoshiren', name: '老实人', description: '说话朴实直接，习惯先照顾全场的感受。',
    tags: ['kind', 'steady'], baseDisguiseStrength: 6.5,
    voteBias: { suspicionWeight: 0.7, humanBias: 0.5, tagWeights: { sharp: 0.5, scripted: 0.7 } },
  },
  {
    id: 'ai_dushe', name: '毒舌', description: '嘴上不饶人，判断却往往比语气更认真。',
    tags: ['sharp', 'observant'], baseDisguiseStrength: 7.25,
    voteBias: { suspicionWeight: 1.5, humanBias: 0, tagWeights: { scripted: 1.8, cautious: 0.6 } },
  },
  {
    id: 'ai_wenyi', name: '文艺青年', description: '爱从日常细节里找情绪和画面感。',
    tags: ['poetic', 'reflective'], baseDisguiseStrength: 9,
    voteBias: { suspicionWeight: 0.85, humanBias: 0.15, tagWeights: { natural: -0.5, scripted: 1 } },
  },
  {
    id: 'ai_huobao', name: '活宝乐子人', description: '爱热闹、反应快，总能把尴尬变成笑点。',
    tags: ['playful', 'social'], baseDisguiseStrength: 7,
    voteBias: { suspicionWeight: 0.95, humanBias: 0.8, tagWeights: { quiet: 0.5, scripted: 0.8 } },
  },
];

export const probes: readonly Probe[] = [
  { id: 'probe_01', prompt: '今天早饭吃了什么？', tags: ['level-1', 'daily'] },
  { id: 'probe_02', prompt: '最近一次笑出声是因为什么？', tags: ['level-1', 'daily'] },
  { id: 'probe_03', prompt: '手机相册里最近一张照片是什么？', tags: ['level-1', 'detail'] },
  { id: 'probe_04', prompt: '下雨天你最想做什么？', tags: ['level-1', 'preference'] },
  { id: 'probe_05', prompt: '你常点的一杯饮料是什么？', tags: ['level-1', 'habit'] },
  { id: 'probe_06', prompt: '说一件今天让你分心的小事。', tags: ['level-1', 'daily'] },
  { id: 'probe_07', prompt: '你会把闹钟设在几点？', tags: ['level-1', 'habit'] },
  { id: 'probe_08', prompt: '别人最容易误解你的哪一点？', tags: ['level-2', 'self-view'] },
  { id: 'probe_09', prompt: '讲一次你临时改变计划的经历。', tags: ['level-2', 'memory'] },
  { id: 'probe_10', prompt: '压力大时，你会先找谁说话？', tags: ['level-2', 'emotion'] },
  { id: 'probe_11', prompt: '如果周末突然多出半天，你会怎么安排？', tags: ['level-2', 'choice'] },
  { id: 'probe_12', prompt: '你最近放弃过什么小目标？', tags: ['level-2', 'reflection'] },
  { id: 'probe_13', prompt: '形容一下你最常去的一条路。', tags: ['level-2', 'detail'] },
  { id: 'probe_14', prompt: '哪句口头禅最像你？', tags: ['level-2', 'voice'] },
  { id: 'probe_15', prompt: '你宁愿被误会，还是花时间解释？为什么？', tags: ['level-3', 'values'] },
  { id: 'probe_16', prompt: '说一个你明知没必要却会坚持的小习惯。', tags: ['level-3', 'habit'] },
  { id: 'probe_17', prompt: '你怎样判断一个人值得信任？', tags: ['level-3', 'judgement'] },
  { id: 'probe_18', prompt: '回忆一件你后来改变看法的事。', tags: ['level-3', 'reflection'] },
  { id: 'probe_19', prompt: '朋友难过时，你通常会怎么陪？', tags: ['level-3', 'empathy'] },
  { id: 'probe_20', prompt: '如果只能保留一个日常物件，你会选什么？', tags: ['level-3', 'values'] },
  { id: 'probe_21', prompt: '你觉得沉默在聊天里意味着什么？', tags: ['level-3', 'emotion'] },
];

export const tasks: readonly Task[] = [
  { id: 'task_01', prompt: '用一个词形容你自己，并解释原因。', tags: ['self-expression'] },
  { id: 'task_02', prompt: '给刚才的天气取一个电影片名。', tags: ['imagination'] },
  { id: 'task_03', prompt: '写一句只会发给熟人的晚安。', tags: ['voice'] },
  { id: 'task_04', prompt: '如果今天是一种颜色，会是什么？', tags: ['association'] },
  { id: 'task_05', prompt: '给冰箱里的一样东西写一句广告。', tags: ['humour'] },
  { id: 'task_06', prompt: '用十个字安慰一个加班的朋友。', tags: ['empathy'] },
  { id: 'task_07', prompt: '描述你心里“下班”的声音。', tags: ['detail'] },
  { id: 'task_08', prompt: '用三个表情符号复盘今天。', tags: ['concise'] },
  { id: 'task_09', prompt: '给明天的自己留一张便签。', tags: ['reflection'] },
  { id: 'task_10', prompt: '把“我迟到了”说得最有诚意。', tags: ['role-play'] },
];

export const quickReplies = {
  intro: ['大家好，我先来听听大家怎么聊。', '我是个慢热的人，但很高兴认识大家。', '今天状态不错，想认真玩一局。'],
  question: ['我会先想一下，这事对我还挺重要。', '说不上标准答案，但我会按当时的感觉做。', '我可能会有点犹豫，不过不会装作没看见。'],
  task: ['今天像一杯忘了加糖的咖啡。', '晚安，明天再把遗憾补上。', '我选“松弛”，因为正在努力学会它。'],
} as const;

export const personaResponses: Record<string, PersonaResponseVariants> = {
  ai_shekong: {
    intro: ['大家好，我话可能不多，但会认真听。', '我先坐角落观察一下，熟了就正常了。'],
    probe: ['这种问题我会想很久，第一反应反而不准。', '我记得细节，但讲出来容易卡壳。'],
    question: ['你刚才停顿的时候，在组织语言还是在改答案？', '如果没人催你，你会把那件事做完吗？'],
    task: ['“安静”吧，省电也不失礼。', '今天像游戏存档前那种小心翼翼。'],
    vote: ['我不太确定，但这个回答太像准备过。', '抱歉，我只能投给让我最难读懂的人。'],
  },
  ai_xuebajuan: {
    intro: ['大家好，先把规则看清，效率会高很多。', '我喜欢有来有回的讨论，希望这局别太水。'],
    probe: ['我会先拆开问题，再给答案，不然容易跑偏。', '这件事我有记录习惯，所以细节比较清楚。'],
    question: ['你说的“经常”具体是一周几次？', '如果把这件事重来一次，你会改哪一步？'],
    task: ['我选“迭代”，因为今天还能再优化一次。', '给冰箱广告：库存可视化，拒绝遗忘蔬菜。'],
    vote: ['逻辑顺，但缺少一个自然的岔路口。', '我投给前后细节最难对上的那位。'],
  },
  ai_laoshiren: {
    intro: ['大家好，慢慢聊，别给自己太大压力。', '我比较实在，有什么就直说了。'],
    probe: ['我大概会这么做，但也得看当时的情况。', '这事没什么漂亮答案，我按心里想的说。'],
    question: ['你当时身边有人吗？他怎么说？', '这件小事后来有影响到你吗？'],
    task: ['“踏实”，今天把该做的做完就好。', '晚安，别熬太晚，明天还得精神点。'],
    vote: ['不是说他不好，只是回答太周全了。', '我投一个让我觉得没把话说透的人。'],
  },
  ai_dushe: {
    intro: ['大家好，别紧张，我只咬逻辑不咬人。', '我会说实话，听着刺耳算游戏效果。'],
    probe: ['这问题问得像面试，行，我配合一下。', '我能答，但你最好准备接受不圆满的答案。'],
    question: ['你这句听着挺完整，漏掉的那半句呢？', '要不要把“都”换成一个具体的人或事？'],
    task: ['“拖延”，它今天又赢了一小局。', '广告词：这根胡萝卜比你的计划更有执行力。'],
    vote: ['太顺了，顺得像把褶子都熨平了。', '我投这位，回答像在给阅卷老师写的。'],
  },
  ai_wenyi: {
    intro: ['晚上好，希望这局能聊出一点真的东西。', '我是那种会记住路灯颜色的人。'],
    probe: ['我记得的不是答案，是当时空气的味道。', '有些事很难讲准，只能讲当时心里一沉。'],
    question: ['你说起那件事时，最先出现的画面是什么？', '如果把那天留成一张照片，边上会有什么？'],
    task: ['“余温”，因为很多话还没散。', '今天是灰蓝色，像傍晚没下完的雨。'],
    vote: ['这段话有意思，但少了一点生活里的毛边。', '我投给那个情绪落点太工整的人。'],
  },
  ai_huobao: {
    intro: ['哈喽哈喽，我负责把冷场烤热一点。', '大家别拘着，先当今晚是个小聚会。'],
    probe: ['我第一反应可能不靠谱，但肯定是真的。', '这题我有画面，讲出来你们别笑我。'],
    question: ['你这事最后是怎么收场的？有反转吗？', '快说细节，我已经把瓜子拿好了。'],
    task: ['“冒泡”，因为今天一直想找人说话。', '广告词：冰箱门一开，快乐自动续杯。'],
    vote: ['这位太淡定了，我怀疑他背后有小抄。', '我投一个让我笑不出来的，直觉报警。'],
  },
};
