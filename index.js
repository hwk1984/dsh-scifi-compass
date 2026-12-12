/**
 * dsh-scifi-compass —— 服务器侧（cordis 插件）
 *
 * 刻意保持空实现：画面全部在客户端 `client.js` 里，服务器侧不注册工具、
 * 不写存储、不占端口。保留这个入口是为了后续需要"设置项持久化 / 命令"时
 * 有地方扩展，而不必改动包结构。
 *
 * 约束：不引入任何依赖（peerDependencies 会让离线安装失败）。
 */

export const name = 'dsh-scifi-compass';

/** 服务器侧没有需要注入的服务。 */
export const inject = [];

/**
 * @param {import('@deepseek-ai/cordis').Context} ctx
 * @param {Record<string, unknown>} config
 */
export function apply(ctx, config) {
  // 预留：将来在此注册设置命名空间或调试命令。
  void ctx;
  void config;
}
