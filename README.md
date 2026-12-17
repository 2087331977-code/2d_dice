# 2D 剧场掷骰 · 2D Cinema Dice

为 Foundry VTT **14.371** 制作的 2D 掷骰动画模块。使用仓库内的定制 PNG/SVG 美术；掷骰结果仍由 Foundry 正常计算并立即写入聊天，本模块只播放不阻塞的视觉层，不替代骰子求值。

## 安装

将整个目录放到 Foundry 用户数据目录的 Data/modules/fvtt-2d-dice/，确保 module.json 位于该目录根部。在世界的「管理模组」中启用 **2D 剧场掷骰**，然后刷新客户端。此模块没有外部 JavaScript、音频或字体依赖。

## 使用

在「配置设置 → 模组设置」中调整世界默认主题和各客户端选项。打开「即时演练台」可在保存前测试表单里选定的主题、舞台横幅或角落浮窗，以及五种预设：

- 普通 d20、优势大成功、劣势大失败、混合骰池、d100。
- 「都市黑金徽章」与「暗金羊皮纸」主题均使用随附美术。
- 点击正在翻转的动画可直接锁定结果；再次点击可关闭。开启「鼠标穿透」后，动画不接收点击。
- 尊重系统「减少动态效果」设置。音效由 WebAudio 即时合成，浏览器音频尚未解锁时会安静跳过。
- 可见的掷骰聊天消息带重播按钮；追加到现有聊天消息的新 Roll 只播放新增部分。
- 暗骰仅在作者客户端且启用「暗骰密印」时显示问号占位。其他无权查看内容的客户端不播放；密印对象不含真实出目或总点数。

本模块不会主动停用其他掷骰特效模组。若同时启用了 3D Dice / Dice So Nice，请在该模组的设置中关闭其自动动画，避免两套效果同时出现。

## 宏 API

在客户端脚本宏中调用：

```js
game.dice2d.preview("adv-crit");               // 不创建聊天消息
game.dice2d.preview("pool", { displayMode: "compact", theme: "arcane-parchment" });
game.dice2d.openStudio();
game.dice2d.skipAll();

const roll = await (new Roll("1d20 + 5")).evaluate();
game.dice2d.playRoll({
  rolls: [roll],
  speakerName: "冒险者",
  flavor: "先攻检定"
});
```

playRoll(source, { broadcast: true }) 可向其他在线客户端播放**公开**自定义掷骰。source 若标记 blind 或含 whisper 接收者，则不会广播。使用 Foundry 聊天消息时，模块会自动按消息可见性播放，无需宏调用。API 另提供 extractRollPresentation(source) 与 getConfig()。

## 验证

在模块根目录运行：

```text
python tests/validate_module.py
git status --short
```

验证脚本仅依赖 Python 3.14 标准库，检查清单、双语键、24 个美术资源、模板、模块路径及 JavaScript 结构。若 PATH 中存在 Node.js，还运行所有 .mjs 的 node --check 和解析器行为样例。项目未附带 Foundry 运行时，因此动画和 ApplicationV2 的游戏内效果仍需在 v14.371 客户端实测。

## 目录

- scripts/：解析、设置、动画、音效、Studio 与 Foundry 钩子。
- styles/dice-2d.css：两主题和两种布局。
- templates/studio.hbs：ApplicationV2 Studio。
- lang/：简体中文与英文。
- assets/：原始定制美术，保持原样。
