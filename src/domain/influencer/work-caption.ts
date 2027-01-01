import type { AppEdition } from './app-edition';
import type { InfluencerTask } from './types';
import type { CaptionCategory } from './work-caption-match';
import { resolvePlayableTaskVideoUri } from './work-preview';

export type CaptionPlatform = 'douyin' | 'xiaohongshu';
export interface WorkCaption {
  title: string;
  body: string;
}

export function canWriteWorkCaption(edition: AppEdition, task: InfluencerTask): boolean {
  return edition === 'cn' && task.status === 'succeeded' && Boolean(resolvePlayableTaskVideoUri(task));
}

// Only insert curated motion or mood cues. The original outfit, setting and
// creator's personal experience need not survive a remake.
type Cue = readonly [pattern: RegExp, phrase: string];
type Draft = readonly [description: string, title: string, body: string];

interface CaptionStyle {
  topic: string;
  subject: string;
  cues: readonly Cue[];
  write: (subject: string) => Draft[];
}

const styles: Record<CaptionCategory, CaptionStyle> = {
  gesture: {
    topic: '这支手势舞',
    subject: '手势舞',
    cues: [[/比心|爱心/, '比心'], [/挥手|招手/, '挥手'], [/猫爪|招财猫/, '猫爪舞'], [/手指舞/, '手指舞'], [/摇摆|摇摇|摇舞/, '摇摆舞']],
    write: (move) => [
      [`她一${move.endsWith('舞') ? '跳' : ''}${move}，我就想跟着学`, `跟着她一起学${move}`, '本来只想看一遍，手已经跟着动了。'],
      [`说好了，${move}就是我们的暗号`, `把${move}当作见面暗号`, '下次她一出场，就用这个动作打招呼吧。'],
      ['哪个手势最像她的招牌动作？', '给她挑个招牌手势吧', '哪一拍的动作，你一看就知道是她？'],
    ],
  },
  daily: {
    topic: '这段随拍',
    subject: '日常',
    cues: [[/阅读|看书|挑书/, '读书日常'], [/走走|漫步|散步/, '散步日常'], [/下班/, '下班时光'], [/旅行|出游/, '旅行碎片'], [/自拍/, '自拍日常'], [/宅家|居家/, '居家日常']],
    write: (moment) => [
      [`今天不赶剧情，看看她的${moment}`, `想把她的${moment}存起来`, '没安排什么大事，偏偏这几秒我看了好几遍。'],
      ['女主角放假，也就这个样子吧', '假如女主角今天放假', '把剧本放一边，今天的时间都归她。'],
      ['明天跟她去逛花市还是看海？', '她的下一站你来挑', '想看她去花市挑花，还是去海边吹风？'],
    ],
  },
  mood: {
    topic: '这个镜头',
    subject: '这一幕',
    cues: [[/回眸|回头/, '这次回眸'], [/旋转|转圈/, '这个转圈'], [/对视|望向/, '这一眼'], [/转身/, '这次转身'], [/特写/, '这个特写']],
    write: (moment) => [
      [`${moment}，像是电影快散场了`, `想让画面停在${moment}`, '明明只有几秒，却好像陪她看完了一整部电影。'],
      ['她没说出口的那句，你听见了吗？', '如果这段画面有台词', '到她开口的那一刻，你觉得她会说什么？'],
      [`把${moment}留给想念的人`, '给想念留几秒空白', '有些话不用说，让这一小段画面替她说。'],
    ],
  },
  guofeng: {
    topic: '这段国风短片',
    subject: '她一出场',
    cues: [[/回眸|回头/, '她一回眸'], [/提灯/, '她提灯而来'], [/缓步|慢步|漫步/, '她缓步而来'], [/转身/, '她一转身'], [/起舞|古典舞/, '她一起舞']],
    write: (scene) => [
      [`${scene}，故事便有了开篇`, `${scene}，像翻开一页旧书`, '这一篇的女主角，我想让她自己写结局。'],
      ['这一回，她要做自己的掌门', '给她写了个江湖开头', '这次想让她自己开宗立派，山门叫什么好？'],
      ['若给她取个古名，你会选哪个字？', '给这位国风女主取个名', '我想在名字里放一个「月」字，你呢？'],
    ],
  },
  sweet: {
    topic: '这个表情',
    subject: '小表情',
    cues: [[/眨眼|wink/i, '眨眼'], [/比心/, '比心'], [/歪头/, '歪头'], [/甜笑|微笑|笑容/, '笑容'], [/吐舌|略略/, '鬼脸']],
    write: (look) => [
      [`她这一个${look}，我先认输`, `偏爱她这个${look}`, '本来想让她装酷，看到这里就改了主意。'],
      ['说好要装酷的，谁先笑了？', '今天的装酷计划又泡汤了', '跟她对视几秒，先笑出来的算输。'],
      ['下次让她撒个娇，还是耍个酷？', '甜妹下一条要换个性格吗', '继续走甜甜的路线，还是让她试一次冷脸？'],
    ],
  },
  change: {
    topic: '这次变装',
    subject: '一换装',
    cues: [[/转身|转圈/, '一转身'], [/拍手/, '一拍手'], [/响指/, '一个响指'], [/卡点/, '踩上这一拍'], [/转场/, '一个转场'], [/秒变/, '一眨眼']],
    write: (beat) => [
      [`${beat}，她连脾气都换了`, `${beat}，像换了个剧本`, '还是同一个她，前后却像两部戏的女主角。'],
      ['变装前后，你想看哪个她的续集？', '变装前后哪一幕更像她', '想挑一幕当下一条的开头，你会留哪一幕？'],
      ['上一秒还没看够，下一秒又心动了', '这个转场让我纠结了', '想从变装前后各截一张，实在选不出封面。'],
    ],
  },
  kpop: {
    topic: '这支女团舞',
    subject: '女团舞',
    cues: [[/甜酷/, '甜酷女团舞'], [/元气|活力/, '元气女团舞'], [/酷飒|帅气/, '酷飒女团舞'], [/卡点/, '女团卡点舞']],
    write: (dance) => [
      [`这支${dance}，我把中心位留给她`, `她的${dance}有点上头`, '原本想跟着看动作，结果全程都在看她的表情。'],
      ['她一开跳，哪里都是打歌舞台', '今天让她当打歌主角', '把镜头交给她，几秒也能跳出一场小舞台。'],
      ['哪一拍适合做她的结尾定格？', '给她选个女团舞定格镜头', '想挑一帧当封面，你会把进度条停在哪？'],
    ],
  },
  beauty: {
    topic: '这次妆造',
    subject: '这次妆造',
    cues: [[/变妆|妆转场/, '这次变妆'], [/眼妆|眼线/, '这个眼妆'], [/编发|盘发|发型/, '这个发型'], [/微醺/, '这个微醺妆'], [/妆容|妆面/, '这个妆面']],
    write: (look) => [
      [`${look}，像给她换了个角色`, `想给${look}配一场戏`, '看着镜头里的她，我连开场白都快想好了。'],
      ['第一眼看她的妆，第二眼猜她的故事', '这个妆有自己的故事', '如果让她带着这个妆去演戏，你想看她演谁？'],
      ['下次给她试清透妆还是明艳妆？', '她的下一次妆造怎么选', '一边是清透淡妆，一边是明艳红唇，你选哪边？'],
    ],
  },
  outfit: {
    topic: '这套穿搭',
    subject: '这套穿搭',
    cues: [[/通勤/, '这套通勤装'], [/街拍|走拍|街头/, '这套街拍造型'], [/旅行|度假/, '这套度假穿搭'], [/法式/, '这套法式穿搭']],
    write: (look) => [
      [`${look}，让她走两步就懂了`, `${look}还是得看动态`, '比起定格照，我更喜欢衣服跟着她动起来的样子。'],
      ['她穿这一身，像要去赴谁的约？', '给她这身搭配找个去处', '穿着这一身去看展，还是去和姐妹喝咖啡？'],
      ['下一套给她搭长靴还是球鞋？', '想给她的衣橱加双鞋', '高筒靴和白球鞋，你更想看她怎么搭？'],
    ],
  },
  jazz: {
    topic: '这段爵士',
    subject: '这段爵士',
    cues: [[/慢摇|慢爵士/, '这段慢摇'], [/甜爵士|甜美/, '这段甜爵士'], [/律动/, '这段律动'], [/卡点/, '这段卡点爵士'], [/力量|爆发/, '这段力量爵士']],
    write: (dance) => [
      [`${dance}，越看越想跟着晃`, `喜欢她跳${dance}的松弛感`, '看她跟着节奏走，连我的肩膀都开始晃了。'],
      ['节拍交给她，我只管单曲循环', '她把节奏跳出了自己的味道', '同一段鼓点，换她来跳就有了另一种感觉。'],
      ['下一支爵士，慢一点还是更有劲？', '下一支爵士想看她怎么跳', '想看她慢慢踩拍子，还是来一段干脆有力的？'],
    ],
  },
};

// These are impressions and story ideas, not claims about the rendered scene.
const angles: readonly [pattern: RegExp, write: (topic: string) => Draft][] = [
  [/甜酷|甜辣|反差/, (topic) => [
    `${topic}，她把甜和酷都占了`, `${topic}到底算甜还是酷`, '我看第一遍选甜，第二遍又想改答案了。',
  ]],
  [/圣诞|跨年|新年|新春/, (topic) => [
    `把她的${topic}当作节日彩蛋`, `${topic}有过节的感觉了`, '节日愿望很简单，想多看她开心几秒。',
  ]],
  [/雪|冬日|冬季|暖冬/, (topic) => [
    `${topic}，适合留到初雪那天看`, `冬天想收藏的${topic}`, '忽然想给她安排一场初雪，下一幕就去看雪吧。',
  ]],
  [/落日|日落|夕阳|暮色|黄昏/, (topic) => [
    `想把${topic}留在太阳下山前`, `${topic}让我想起了晚霞`, '舍不得按暂停，也舍不得让天黑得太快。',
  ]],
  [/清冷|冷艳|冷感|暗黑|暗调/, (topic) => [
    `${topic}，有点生人勿近的意思`, `${topic}里的她好有距离感`, '要是给她写句台词，我想用「别跟过来」。',
  ]],
  [/夜色|夜景|深夜|霓虹|夜晚/, (topic) => [
    `${topic}，想等夜深了再看一遍`, `适合深夜重播的${topic}`, '今晚想给她的故事配一段很慢的旁白。',
  ]],
  [/复古|港风|胶片|老电影/, (topic) => [
    `${topic}，像从旧电影里剪下来的`, `${topic}有种老电影的味道`, '如果这是她的电影，你想把故事放在哪一年？',
  ]],
  [/元气|活力|热力|动感/, (topic) => [
    `早八的我，需要她的${topic}`, `靠${topic}把自己叫醒了`, '刚才还有点没睡醒，看完已经想跟她出门玩了。',
  ]],
  [/酷飒|帅气|御姐|气场|飒爽/, (topic) => [
    `${topic}，有她说了算的气势`, `${topic}想让她演大女主`, '想给她写一场戏，一出场就让全场安静下来。',
  ]],
  [/温柔|温婉|柔光|松弛|慵懒|治愈/, (topic) => [
    `看完${topic}，想把今天过慢一点`, `${topic}让我慢了下来`, '好喜欢她不着急的样子，像在说晚点也没关系。',
  ]],
  [/甜妹|甜美|甜舞|萌系|可爱|俏皮|清甜/, (topic) => [
    `${topic}看完，今天的奶茶就点无糖了`, `${topic}的甜度刚刚好`, '才看了几秒，我的嘴角就跟着她往上跑。',
  ]],
  [/海边|海风|海滩|沙滩|海岛/, (topic) => [
    `${topic}，好像能听见海浪`, `好想给${topic}配上海风`, '看着她，突然就很想把周末留给海边。',
  ]],
  [/舞台|聚光灯|打歌/, (topic) => [
    `看完${topic}，想给她喊一声返场`, `她的${topic}值得返场`, '下一次给她留个更大的舞台，你想看她表演什么？',
  ]],
];

export function buildWorkCaptions(
  category: CaptionCategory,
  sourceTitle: string,
  platform: CaptionPlatform,
  workId = '',
): WorkCaption[] {
  const style = styles[category];
  const cue = style.cues.find(([pattern]) => pattern.test(sourceTitle))?.[1];
  const drafts = style.write(cue ?? style.subject);
  const angle = angles.find(([pattern]) => pattern.test(sourceTitle));
  if (angle) drafts.splice(cue ? 1 : 0, 0, angle[1](style.topic));
  // With no specific cue, vary the opening across works while keeping both
  // platforms and subsequent visits to the same work in the same order.
  if (!cue && !angle && workId) {
    const offset = workId.charCodeAt(workId.length - 1) % drafts.length;
    drafts.push(...drafts.splice(0, offset));
  }
  return drafts.map(([description, title, body]) =>
    platform === 'douyin' ? { title: '', body: description } : { title, body },
  );
}
