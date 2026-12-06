// Linux Command Reference + Chmod Permission Calculator — 100% local reference & interactive permission workbench.
var LinuxTool = (function () {
  function t(key) { return (window.__t && window.__t(key)) || key; }
  function escapeHtml(value) {
    return String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  var FILE_TEXT_CMDS = [
    ["ls",     "列出目录内容", "ls -la /var/log", "List directory contents", "-l 长格式，-a 含隐藏文件，-h 人类可读大小"],
    ["cd",     "切换工作目录", "cd /etc && cd -", "Change directory", "cd - 返回上次目录，cd ~ 回 home"],
    ["cp",     "复制文件或目录", "cp -r src/ dst/", "Copy files/directories", "-r 递归复制目录，-p 保留权限时间戳"],
    ["mv",     "移动 / 重命名", "mv old.txt new.txt", "Move or rename", "同分区移动仅改 inode，跨分区实际是 cp+rm"],
    ["rm",     "删除文件或目录", "rm -rf ./tmp", "Remove files/directories", "⚠ -rf 不确认递归删除，慎用"],
    ["mkdir",  "创建目录", "mkdir -p a/b/c", "Create directory", "-p 递归创建父目录，已存在不报错"],
    ["find",   "搜索文件", "find . -name '*.log' -mtime -7", "Find files by name/date/size", "-exec 可对结果执行命令"],
    ["tree",   "树形显示目录结构", "tree -L 2 /etc", "Show directory tree", "-L 限制深度，-d 仅目录"],
    ["stat",   "查看文件详细信息", "stat /etc/hosts", "Show file metadata", "含 inode、权限、时间戳、大小"],
    ["touch",  "创建空文件 / 更新时间戳", "touch -t 202607070000 file", "Create file or update timestamp", "常用于触发 make / 容器重启检测"],
    ["ln",     "创建链接", "ln -s /usr/bin/python3 /usr/bin/python", "Create hard/symbolic link", "-s 软链接（符号链接），无 -s 硬链接"],
    ["grep",   "文本搜索", "grep -rn 'error' /var/log/", "Search text with regex", "-r 递归，-n 显示行号，-i 忽略大小写，-v 反向匹配"],
    ["sed",    "流式文本编辑", "sed -i 's/foo/bar/g' file.txt", "Stream editor", "-i 原地替换，'s/old/new/g' 全局替换"],
    ["awk",    "文本处理语言", "awk '{print $1, $NF}' file.txt", "Column-based text processing", "$1 第1列，$NF 最后1列，-F: 指定分隔符"],
    ["cat",    "查看 / 拼接文件", "cat file1 file2 > merged", "Concatenate files", "-n 显示行号，tac 反向输出"],
    ["head",   "查看文件头部", "head -n 20 log.txt", "Show first lines", "默认 10 行，-n 指定行数"],
    ["tail",   "查看文件尾部", "tail -f /var/log/syslog", "Show last lines / follow", "-f 跟踪追加，-n 指定行数"],
    ["wc",     "统计行数字数", "wc -l *.js", "Word/line/char count", "-l 行数，-w 单词数，-c 字节数"],
    ["sort",   "排序文本行", "sort -n -k2 file.txt", "Sort lines", "-n 数字排序，-r 倒序，-u 去重，-k 按第N列"],
    ["uniq",   "去重相邻行", "sort file | uniq -c", "Deduplicate adjacent lines", "-c 计数，-d 仅重复行，常配合 sort"],
    ["cut",    "按分隔符截取", "cut -d',' -f1,3 data.csv", "Cut by delimiter", "-d 分隔符，-f 字段编号"],
    ["tr",     "字符替换 / 删除", "echo 'HELLO' | tr 'A-Z' 'a-z'", "Translate characters", "-d 删除指定字符，-s 压缩重复"],
    ["diff",   "比较文件差异", "diff -u old.txt new.txt", "Compare files line by line", "-u unified 格式，-r 递归比较目录"],
  ];

  var PROC_PERF_CMDS = [
    ["ps",     "查看进程快照", "ps aux | grep nginx", "Process snapshot", "a=所有用户，u=用户格式，x=含无终端的"],
    ["top / htop", "实时查看 CPU、内存与高负载进程", "top -H -p 1234", "Monitor processes and CPU/memory", "按 P 按 CPU 排序，M 按内存排序，1 看多核"],
    ["kill",   "发送信号给进程", "kill -9 1234", "Send signal to process", "-9 SIGKILL 强制杀，-15 SIGTERM 优雅终止"],
    ["pgrep",  "按名称查 PID", "pgrep -f 'python app.py'", "Find process by name", "-f 匹配完整命令行，-l 同时显示名称"],
    ["jobs",   "查看后台任务", "jobs -l", "List background jobs", "仅当前 shell 会话有效"],
    ["bg/fg",  "后台 / 前台切换", "fg %1", "Move job to background/foreground", "bg %1 继续后台运行，fg %1 拉回前台"],
    ["nohup",  "不受挂断影响的运行", "nohup ./script.sh &", "Run immune to hangups", "输出默认写入 nohup.out"],
    ["screen", "会话保持", "screen -S mysession", "Persistent terminal session", "Ctrl+A D 分离，screen -r 恢复"],
    ["tmux",   "终端复用器", "tmux new -s dev", "Terminal multiplexer", "Ctrl+B D 分离，tmux attach -t dev 恢复"],
    ["free -h", "查看物理内存与 Swap 占用", "free -h -s 2", "Show memory and swap usage", "关注 available 列（含可回收缓存），而非单纯 free"],
    ["vmstat 1", "每秒采样 CPU/IO/上下文切换", "vmstat 1 10", "Report virtual memory statistics", "wa 高说明磁盘 I/O 等待严重，si/so 高说明换页"],
    ["iostat -xz 1", "查看磁盘吞吐、IOPS 与延迟", "iostat -xz 1 5", "Monitor block device I/O stats", "%util 接近 100% 或 await 飙升表示磁盘瓶颈"],
    ["lsof -i / +L1", "查端口占用或已删未释放的大文件", "sudo lsof +L1", "Find open ports or unlinked files", "df 满但 du 不大时，常见进程仍占着已删除日志"],
    ["strace -f -p", "跟踪进程系统调用", "sudo strace -e trace=file -p 1234", "Trace system calls and signals", "定位进程卡死或找不到配置文件的利器"],
    ["dmesg -T", "带可读时间查看内核环形日志", "dmesg -T | grep -i oom", "Print kernel ring buffer with dates", "排查 OOM Killer 杀进程及硬件错误首选"],
    ["sysctl -a / -p", "查看或热加载内核参数", "sudo sysctl -p /etc/sysctl.conf", "Configure kernel parameters at runtime", "调优端口范围、文件句柄与 TCP 连接参数"],
    ["uptime / w", "查看运行时间与 1/5/15 分钟负载", "uptime", "Show system uptime and load averages", "Load 长期大于 CPU 核心数表示计算或 IO 排队"],
  ];

  // Each: [command, description (zh), example, description (en), note]
  var SYSTEMD_CMDS = [
    ["systemctl status", "查看服务运行状态与最近日志", "systemctl status nginx --no-pager", "Check service status and recent logs", "退出码 0 表示运行中；加 --no-pager 直接输出"],
    ["systemctl start/stop/restart", "启动 / 停止 / 重启服务", "sudo systemctl restart nginx", "Start, stop or restart a unit", "修改配置后常用 reload 平滑重载"],
    ["systemctl enable/disable", "设置或取消开机自启", "sudo systemctl enable --now docker", "Enable or disable service at boot", "--now 表示设置自启的同时立即启动"],
    ["systemctl daemon-reload", "重新加载 systemd 单元文件", "sudo systemctl daemon-reload", "Reload unit file definitions", "修改 /etc/systemd/system/*.service 后必须执行"],
    ["systemctl list-units", "列出当前加载的服务单元", "systemctl list-units --type=service --state=failed", "List systemd units", "快速排查启动失败的服务"],
    ["journalctl -u", "查看指定服务的日志", "journalctl -u nginx -f --since '1 hour ago'", "Follow logs for a systemd unit", "-f 实时跟踪；-n 100 查看最后 100 行"],
    ["journalctl -p err", "只看错误及以上级别日志", "journalctl -p err -b", "Filter logs by priority", "-b 限定为本次启动以来的日志"],
    ["journalctl --vacuum-time", "清理过期 systemd 日志", "sudo journalctl --vacuum-time=7d", "Trim old journal logs", "也可用 --vacuum-size=500M 限制体积"],
    ["timedatectl", "查看与设置系统时区/NTP", "sudo timedatectl set-timezone Asia/Shanghai", "Inspect and configure time/timezone", "确认 NTP synchronized 状态是否正常"],
    ["hostnamectl", "查看或修改主机名", "sudo hostnamectl set-hostname web-prod-01", "Query and change system hostname", "写入 /etc/hostname 并立即生效"],
    ["crontab -e / -l", "编辑或查看定时任务", "crontab -l", "Edit or list user cron jobs", "系统级定时任务通常在 /etc/cron.d/"],
  ];

  var PKG_CMDS = [
    ["apt update && apt upgrade", "更新索引并升级软件包 (Debian/Ubuntu)", "sudo apt update && sudo apt upgrade -y", "Update index and upgrade packages", "生产环境建议先 apt list --upgradable"],
    ["apt install / remove", "安装或卸载软件包", "sudo apt install -y curl htop && sudo apt purge -y pkg", "Install or purge packages", "purge 会连同配置文件一并清除"],
    ["apt search / show", "搜索软件包或查看详情", "apt show nginx", "Search or inspect package info", "dpkg -L pkg 可列出已安装文件路径"],
    ["dpkg -i / -l", "本地安装 .deb 或列出已安装包", "sudo dpkg -i app.deb && sudo apt -f install", "Install local .deb or list packages", "缺少依赖时跟一句 apt -f install 自动补齐"],
    ["dnf / yum install", "RHEL/CentOS/Rocky 包管理", "sudo dnf install -y epel-release nginx", "Install packages on RHEL-family", "dnf list installed 可检索已安装软件"],
    ["rpm -qa / -ql", "查询已安装 RPM 包及文件", "rpm -qa | grep openssl", "Query installed RPM packages", "-qf /path/file 可反查文件属于哪个包"],
    ["pacman -Syu / -Ss", "Arch Linux 全系统更新与搜索", "sudo pacman -Syu && pacman -Ss ripgrep", "Upgrade and search on Arch Linux", "-Rns 可连同无用依赖一起清理"],
    ["apk add / del", "Alpine Linux 轻量包管理", "apk add --no-cache curl ca-certificates", "Install packages in Alpine / Docker", "--no-cache 避免在容器镜像留下索引缓存"],
    ["snap list / refresh", "管理 Snap 应用包", "snap list", "List or refresh Snap packages", "常用于 Ubuntu 服务器上的 certbot 等工具"],
  ];

  var USER_CMDS = [
    ["useradd / adduser", "创建新用户", "sudo useradd -m -s /bin/bash deploy", "Create a new user account", "-m 自动建家目录，-s 指定默认 shell"],
    ["usermod -aG", "将用户追加到附加组", "sudo usermod -aG docker,sudo deploy", "Add user to supplementary groups", "⚠ 务必带 -a（追加），否则会覆盖原有组"],
    ["userdel -r", "删除用户及其家目录", "sudo userdel -r olduser", "Delete user and home directory", "先确认无运行中进程及重要文件"],
    ["id / whoami / groups", "查看当前用户与 UID/GID 组信息", "id deploy", "Print user UID, GID and groups", "排查目录权限不足时第一步核对归属组"],
    ["passwd / chage", "修改密码或查看密码过期策略", "sudo chage -l deploy", "Change password or aging info", "sudo passwd -l user 可锁定账号登录"],
    ["chmod", "修改文件或目录权限", "chmod 755 script.sh && chmod 600 ~/.ssh/id_ed25519", "Change file mode bits", "可在本页 Chmod 子标签精确换算权限位"],
    ["chown / chgrp", "修改文件属主与属组", "sudo chown -R www-data:www-data /var/www/site", "Change owner and group", "-R 递归修改目录下所有子文件"],
    ["setfacl / getfacl", "设置/查看扩展 ACL 精细权限", "setfacl -m u:deploy:rwx /data/shared", "Set or inspect file ACLs", "比传统 u/g/o 更灵活的多用户授权"],
    ["sudo",   "以 root 身份执行", "sudo systemctl restart nginx", "Execute as superuser", "-i 以 root 登录 shell，-u 指定用户"],
    ["su",     "切换用户", "su - username", "Switch user", "- 参数同时切换环境变量到目标用户"],
    ["visudo", "安全编辑 sudoers 授权配置", "sudo visudo -f /etc/sudoers.d/deploy", "Safely edit sudoers rules", "保存前自动语法校验，防止改坏无法 sudo"],
    ["umask",  "查看或设置新建文件默认掩码", "umask 022", "Set default file creation mask", "022 对应新建文件 644、目录 755"],
  ];

  var NET_CMDS = [
    ["ssh",    "远程登录服务器", "ssh user@192.168.1.100", "Secure Shell remote login", "-p 指定端口；-i 指定私钥；-L 本地端口转发"],
    ["ssh-keygen","生成 SSH 密钥对", "ssh-keygen -t ed25519 -C 'your@email'", "Generate SSH key pair", "免密登录第1步；ed25519 更安全更快，兼容用 rsa"],
    ["ssh-copy-id","复制公钥到远程机器", "ssh-copy-id user@192.168.1.100", "Install public key on remote server", "免密登录第2步；之后 ssh 无需密码；本质是把 ~/.ssh/id_*.pub 追加到远程 ~/.ssh/authorized_keys"],
    ["scp",    "远程拷贝文件", "scp file.txt user@host:/path/", "Secure copy over SSH", "-r 递归目录，-P 指定端口"],
    ["rsync",  "高效同步文件", "rsync -avz src/ dst/", "Remote sync", "-a 归档模式，-z 压缩，--delete 删除多余"],
    ["ip addr / ip route", "查看网卡 IP 与路由表", "ip -br addr && ip route show", "Show interfaces and routing table", "-br 简洁表格输出，替代老旧 ifconfig"],
    ["ss -tulpn", "查看监听端口与对应进程", "sudo ss -tulpn", "List listening TCP/UDP sockets", "-t TCP -u UDP -l 监听 -n 数字 -p 进程"],
    ["netstat","查看网络状态", "netstat -tlnp", "Network statistics", "-t TCP，-l 监听，-n 数字地址，-p 进程"],
    ["ufw allow / status", "Ubuntu 简易防火墙管理", "sudo ufw allow 22/tcp && sudo ufw status verbose", "Manage UFW firewall rules", "启用前务必先放行 SSH 22 端口"],
    ["firewall-cmd", "CentOS/RHEL Firewalld 防火墙", "sudo firewall-cmd --permanent --add-port=443/tcp && sudo firewall-cmd --reload", "Manage firewalld zones and ports", "--permanent 规则必须 reload 才生效"],
    ["iptables -L -n -v", "查看内核 Netfilter 规则链", "sudo iptables -L -n -v --line-numbers", "Inspect iptables filter rules", "排查 NAT / 容器网桥转发必备"],
    ["nmcli", "NetworkManager 命令行联网配置", "nmcli device status && nmcli con show", "Control NetworkManager from CLI", "支持修改静态 IP、DNS 与网关"],
    ["ping",   "测试网络连通性", "ping -c 4 8.8.8.8", "Test network connectivity", "-c 次数，-i 间隔秒数"],
    ["curl -I / -v", "排查 HTTP 响应头与 TLS 握手", "curl -I -s https://example.com", "Inspect HTTP headers and TLS", "-v 可打印完整 TLS 证书与连接耗时"],
    ["wget",   "下载文件", "wget -c https://example.com/file.zip", "Non-interactive download", "-c 断点续传，-r 递归下载"],
    ["nc",     "网络调试瑞士军刀", "nc -lvp 8888", "Netcat — TCP/UDP read/write", "-l 监听，-v 详细，-p 端口"],
    ["dig",    "DNS 查询", "dig +short A example.com", "DNS lookup utility", "比 nslookup 更详细，+short 精简输出"],
    ["nslookup","DNS 查询", "nslookup example.com 8.8.8.8", "Query DNS records", "简单 DNS 查询，最后参数指定 DNS 服务器"],
    ["tcpdump", "抓包分析网络流量", "sudo tcpdump -i any port 443 -nn -c 50", "Capture network packets", "-w out.pcap 保存后可用 Wireshark 分析"],
    ["mtr / traceroute", "实时路径与丢包诊断", "mtr -r -c 20 example.com", "Diagnose route hops and packet loss", "结合 ping 与 traceroute 定位中间链路抖动"],
  ];

  var DISK_ARCH_CMDS = [
    ["df -hT", "查看各分区容量与文件系统类型", "df -hT", "Show disk space and filesystem type", "-i 可检查 inode 是否耗尽（小文件过多常见）"],
    ["du -sh", "统计目录占用大小", "du -sh /* 2>/dev/null | sort -h", "Summarize directory disk usage", "--max-depth=1 逐层定位大目录"],
    ["lsblk -f", "树形查看块设备、挂载点与 UUID", "lsblk -f", "List block devices and filesystems", "配置 /etc/fstab 时可直接抄 UUID"],
    ["blkid", "查看分区的 UUID 与 PARTUUID", "sudo blkid /dev/nvme0n1p1", "Locate block device attributes", "挂载磁盘推荐用 UUID 防止盘符漂移"],
    ["fdisk -l / parted", "查看磁盘分区表", "sudo fdisk -l", "Display disk partition tables", "大于 2TB 磁盘需使用 GPT 分区表"],
    ["mount / umount", "挂载或卸载文件系统", "sudo mount /dev/sdb1 /mnt/data", "Mount or unmount filesystems", "提示 target is busy 可用 lsof /mnt/data 排查"],
    ["ncdu", "交互式磁盘占用分析器", "ncdu /var", "Interactive disk usage analyzer", "方向键钻取子目录，清理空间极快"],
    ["lvs / vgs / pvs", "查看 LVM 逻辑卷与卷组状态", "sudo lvs && sudo vgs", "Inspect LVM volumes and groups", "扩容常用 lvextend -r -L +20G ..."],
    ["fsck", "检查与修复文件系统错误", "sudo fsck -n /dev/sdb1", "Check and repair Linux filesystem", "⚠ 修复前务必先卸载，-n 仅只读检查"],
    ["tar",    "归档 / 解归档", "tar -czvf a.tar.gz dir/", "Tape archive", "-c 创建 -x 解压 -z gzip -v 详细 -f 文件"],
    ["gzip",   "GZIP 压缩", "gzip -k file.txt", "Compress with gzip", "-k 保留原文件，-d 解压（同 gunzip）"],
    ["gunzip", "GZIP 解压", "gunzip file.txt.gz", "Decompress gzip", "等价于 gzip -d"],
    ["zip",    "ZIP 压缩", "zip -r archive.zip dir/", "Create ZIP archive", "-r 递归，-e 加密，-P 密码"],
    ["unzip",  "ZIP 解压", "unzip archive.zip -d /tmp", "Extract ZIP archive", "-d 指定目标目录，-l 仅列出内容"],
    ["7z",     "7-Zip 高压缩比", "7z a -mx=9 a.7z dir/", "7-Zip archiver", "a=添加 x=解压 -mx=9 最高压缩"],
    ["zstd",   "Zstandard 压缩", "zstd -d file.zst", "Zstandard compression", "比 gzip 更快、压缩比更高"],
  ];

  var SHELL_CMDS = [
    ["|",     "管道 — 连接命令", "cat log.txt | grep ERROR | wc -l", "Pipe stdout → stdin", "Shell 核心哲学：小命令组合成复杂逻辑"],
    [">",     "重定向输出(覆盖)", "echo 'data' > file.txt", "Redirect stdout (overwrite)", ">> 追加写入；2> 重定向 stderr；&> 全部重定向"],
    ["&",     "后台运行", "./long-task.sh &", "Run in background", "nohup 配合使用以免疫终端退出"],
    ["&&",    "逻辑与 — 前成功才执行", "make && make install", "AND — run next only if success", "|| 逻辑或 — 前失败才执行"],
    ["alias", "创建命令别名", "alias ll='ls -lah'", "Create command alias", "持久化写入 ~/.bashrc 或 ~/.zshrc"],
    ["tee",   "同时输出到文件和屏幕", "./script 2>&1 | tee log.txt", "Write to stdout and file", "调试利器，-a 追加模式"],
    ["~/.ssh/config","SSH 主机别名配置", "echo -e 'Host dev\n  HostName 10.0.0.5\n  User ubuntu\n  IdentityFile ~/.ssh/id_ed25519' >> ~/.ssh/config", "SSH client config for aliases", "配置后可直接 ssh dev 登录，免去每次输入 IP/用户名/密钥路径"],
    ["xargs", "将 stdin 转为参数", "find . -name '*.tmp' | xargs rm", "Build commands from stdin", "-P N 并行执行，-I {} 占位符替换"],
    ["curl | bash","执行远程脚本","curl -s https://example.com/script.sh | bash","Execute remote script via pipe","⚠️ 务必确认来源可信；建议先 curl -s URL | less 检查内容再执行"],
    ["curl -o","下载后执行(更安全)","curl -s URL -o install.sh && bash install.sh","Download then execute (safer)","先下载到本地文件，检查无误后再运行，比直接管道更安全"],
    ["uname",  "系统内核信息", "uname -a", "System info", "-a 全部信息，-r 内核版本，-m 架构"],
    ["who",    "查看登录用户", "who -a", "Logged-in users", "w 命令显示更详细活动信息"],
    ["history","查看命令历史", "history | grep curl", "Command history", "!! 重复上条，!$ 上条最后参数"],
    ["env",    "显示环境变量", "env | grep PATH", "Environment variables", "printenv 同功能，export 设置变量"],
    ["which",  "查找命令路径", "which python3", "Locate a command", "type 命令在 shell 内更准确"],
  ];

  var DOC_GROUPS = [
    {
      titleKey: "linux.linksOfficial",
      items: [
        { name: "Linux man-pages (kernel.org)", url: "https://man7.org/linux/man-pages/", descZh: "权威 Linux 系统调用与命令行手册页", descEn: "Canonical Linux manual pages" },
        { name: "tldr pages", url: "https://tldr.sh/", descZh: "社区维护的极简命令示例速查", descEn: "Simplified, example-driven man pages" },
        { name: "ArchWiki", url: "https://wiki.archlinux.org/", descZh: "最详尽的 Linux 内核、网络、systemd 与调优百科", descEn: "Comprehensive Linux administration documentation" },
      ]
    },
    {
      titleKey: "linux.linksDistro",
      items: [
        { name: "Ubuntu Server Documentation", url: "https://ubuntu.com/server/docs", descZh: "Ubuntu 服务器、Netplan、UFW 与服务部署官方指南", descEn: "Official Ubuntu server administration docs" },
        { name: "systemd Reference", url: "https://systemd.io/", descZh: "systemd 服务单元、journald 与定时器规范", descEn: "Official systemd project documentation" },
        { name: "ExplainShell", url: "https://explainshell.com/", descZh: "粘贴复杂 Shell/Linux 命令逐参数拆解解释", descEn: "Interactive breakdown of shell command flags" },
      ]
    }
  ];

  var CMD_GROUPS = [
    { id: "filetext", i18n: "linux.tabFileText", data: FILE_TEXT_CMDS },
    { id: "procperf", i18n: "linux.tabProcPerf", data: PROC_PERF_CMDS },
    { id: "systemd",  i18n: "linux.tabSystemd",  data: SYSTEMD_CMDS },
    { id: "pkg",      i18n: "linux.tabPkg",      data: PKG_CMDS },
    { id: "user",     i18n: "linux.tabUser",     data: USER_CMDS },
    { id: "net",      i18n: "linux.tabNet",      data: NET_CMDS },
    { id: "diskarch", i18n: "linux.tabDiskArch", data: DISK_ARCH_CMDS },
    { id: "shell",    i18n: "linux.tabShell",    data: SHELL_CMDS }
  ];

  var HASH_ALIAS = {
    file: "filetext",
    text: "filetext",
    proc: "procperf",
    perf: "procperf",
    sys: "shell",
    perm: "user",
    disk: "diskarch",
    arch: "diskarch"
  };

  // ── Chmod pure calculations ──

  function maskToResult(mask) {
    var m = Number(mask) & 0o7777;
    var special = (m >> 9) & 7;
    var owner = (m >> 6) & 7;
    var group = (m >> 3) & 7;
    var other = m & 7;
    function rwx(bits, specialBit, sCharLower, sCharUpper) {
      var r = (bits & 4) ? "r" : "-";
      var w = (bits & 2) ? "w" : "-";
      var x;
      if (specialBit) x = (bits & 1) ? sCharLower : sCharUpper;
      else x = (bits & 1) ? "x" : "-";
      return r + w + x;
    }
    var symbolic = rwx(owner, special & 4, "s", "S") + rwx(group, special & 2, "s", "S") + rwx(other, special & 1, "t", "T");
    var octal3 = String(owner) + String(group) + String(other);
    var octal4 = String(special) + octal3;
    return {
      mask: m,
      special: special,
      owner: owner,
      group: group,
      other: other,
      octal: special ? octal4 : octal3,
      octal4: octal4,
      symbolic: symbolic,
      fileSymbolic: "-" + symbolic,
      dirSymbolic: "d" + symbolic
    };
  }

  function fromOctal(raw) {
    var text = String(raw || "").trim();
    if (!/^[0-7]{3,4}$/.test(text)) throw new Error("Invalid octal mode");
    return maskToResult(parseInt(text, 8));
  }

  function fromSymbolic(raw) {
    var text = String(raw || "").trim();
    if (/^[-dlcbps]/i.test(text) && text.length === 10) text = text.slice(1);
    if (!/^[r-][w-][xsStT-][r-][w-][xsStT-][r-][w-][xtT-]$/.test(text)) {
      throw new Error("Invalid symbolic mode");
    }
    function parseTriplet(str, allowS) {
      var val = 0;
      var sp = 0;
      if (str[0] === "r") val |= 4;
      if (str[1] === "w") val |= 2;
      var c = str[2];
      if (c === "x") val |= 1;
      else if (allowS && c === "s") { val |= 1; sp = 1; }
      else if (allowS && c === "S") { sp = 1; }
      else if (!allowS && c === "t") { val |= 1; sp = 1; }
      else if (!allowS && c === "T") { sp = 1; }
      return { val: val, sp: sp };
    }
    var u = parseTriplet(text.slice(0, 3), true);
    var g = parseTriplet(text.slice(3, 6), true);
    var o = parseTriplet(text.slice(6, 9), false);
    var mask = ((u.sp << 2 | g.sp << 1 | o.sp) << 9) | (u.val << 6) | (g.val << 3) | o.val;
    return maskToResult(mask);
  }

  function toOctalAndSymbolic(mask) {
    return maskToResult(mask);
  }

  function buildChmodHtml() {
    var presets = [
      ["600", t("chmod.preset600")],
      ["644", t("chmod.preset644")],
      ["755", t("chmod.preset755")],
      ["750", t("chmod.preset750")],
      ["775", t("chmod.preset775")],
      ["777", t("chmod.preset777")],
      ["1777", t("chmod.preset1777")],
      ["4755", t("chmod.preset4755")]
    ];
    return '<div class="local-tool chmod-tool">' +
      '  <p class="tool-intro">' + t("chmod.intro") + '</p>' +
      '  <section class="tool-panel">' +
      '    <div class="chmod-inputs">' +
      '      <label class="tool-field"><span>' + t("chmod.octalLabel") + '</span><input id="chmod-octal" class="local-code-input" value="755" maxlength="4" spellcheck="false" autocomplete="off"></label>' +
      '      <label class="tool-field"><span>' + t("chmod.symbolicLabel") + '</span><input id="chmod-symbolic" class="local-code-input" value="-rwxr-xr-x" maxlength="10" spellcheck="false" autocomplete="off"></label>' +
      '      <div class="chmod-cmds">' +
      '        <button id="chmod-copy-file" type="button" class="jt-btn"><code id="chmod-cmd-file">chmod 755 file</code></button>' +
      '        <button id="chmod-copy-dir" type="button" class="jt-btn"><code id="chmod-cmd-dir">chmod -R 755 dir</code></button>' +
      '      </div>' +
      '    </div>' +
      '    <p id="chmod-warning" class="jt-msg" role="status"></p>' +
      '    <div class="chmod-matrix" role="group" aria-label="' + t("chmod.matrixLabel") + '">' +
      '      <div class="chmod-col"><h3>' + t("chmod.owner") + ' (u)</h3>' +
      '        <label class="local-check"><input type="checkbox" data-bit="256"> <span>' + t("chmod.read") + ' (4)</span></label>' +
      '        <label class="local-check"><input type="checkbox" data-bit="128"> <span>' + t("chmod.write") + ' (2)</span></label>' +
      '        <label class="local-check"><input type="checkbox" data-bit="64"> <span>' + t("chmod.exec") + ' (1)</span></label>' +
      '      </div>' +
      '      <div class="chmod-col"><h3>' + t("chmod.group") + ' (g)</h3>' +
      '        <label class="local-check"><input type="checkbox" data-bit="32"> <span>' + t("chmod.read") + ' (4)</span></label>' +
      '        <label class="local-check"><input type="checkbox" data-bit="16"> <span>' + t("chmod.write") + ' (2)</span></label>' +
      '        <label class="local-check"><input type="checkbox" data-bit="8"> <span>' + t("chmod.exec") + ' (1)</span></label>' +
      '      </div>' +
      '      <div class="chmod-col"><h3>' + t("chmod.public") + ' (o)</h3>' +
      '        <label class="local-check"><input type="checkbox" data-bit="4"> <span>' + t("chmod.read") + ' (4)</span></label>' +
      '        <label class="local-check"><input type="checkbox" data-bit="2"> <span>' + t("chmod.write") + ' (2)</span></label>' +
      '        <label class="local-check"><input type="checkbox" data-bit="1"> <span>' + t("chmod.exec") + ' (1)</span></label>' +
      '      </div>' +
      '      <div class="chmod-col"><h3>' + t("chmod.special") + '</h3>' +
      '        <label class="local-check"><input type="checkbox" data-bit="2048"> <span>SetUID (4)</span></label>' +
      '        <label class="local-check"><input type="checkbox" data-bit="1024"> <span>SetGID (2)</span></label>' +
      '        <label class="local-check"><input type="checkbox" data-bit="512"> <span>Sticky (1)</span></label>' +
      '      </div>' +
      '    </div>' +
      '  </section>' +
      '  <section class="tool-panel">' +
      '    <h2>' + t("chmod.presetsTitle") + '</h2>' +
      '    <div class="chmod-presets">' +
      presets.map(function (p) {
        return '<button type="button" class="chmod-preset" data-chmod-preset="' + p[0] + '"><code>' + p[0] + '</code><span>' + p[1] + '</span></button>';
      }).join("") +
      '    </div>' +
      '  </section>' +
      '</div>';
  }

  function bindChmod(section) {
    var state = fromOctal("755");
    var octalEl = section.querySelector("#chmod-octal");
    var symEl = section.querySelector("#chmod-symbolic");
    var warnEl = section.querySelector("#chmod-warning");
    var checkboxes = section.querySelectorAll("[data-bit]");

    function render(skip) {
      if (skip !== "octal") octalEl.value = state.octal;
      if (skip !== "symbolic") symEl.value = state.fileSymbolic;
      section.querySelector("#chmod-cmd-file").textContent = "chmod " + state.octal + " file";
      section.querySelector("#chmod-cmd-dir").textContent = "chmod -R " + state.octal + " dir";
      checkboxes.forEach(function (box) {
        box.checked = Boolean(state.mask & Number(box.dataset.bit));
      });
      if ((state.other & 2) && !(state.special & 1)) {
        warnEl.className = "jt-msg jt-msg-error";
        warnEl.textContent = "⚠ " + t("chmod.worldWritableWarning");
      } else {
        warnEl.className = "jt-msg jt-msg-ok";
        warnEl.textContent = "✓ " + t("chmod.octal4Label") + ": " + state.octal4 + " · ls: " + state.dirSymbolic;
      }
    }

    checkboxes.forEach(function (box) {
      box.addEventListener("change", function () {
        var mask = 0;
        checkboxes.forEach(function (b) { if (b.checked) mask |= Number(b.dataset.bit); });
        state = maskToResult(mask);
        render();
      });
    });
    octalEl.addEventListener("input", function () {
      try { state = fromOctal(this.value); render("octal"); }
      catch (_) { warnEl.className = "jt-msg jt-msg-error"; warnEl.textContent = t("chmod.invalidOctal"); }
    });
    symEl.addEventListener("input", function () {
      try { state = fromSymbolic(this.value); render("symbolic"); }
      catch (_) { warnEl.className = "jt-msg jt-msg-error"; warnEl.textContent = t("chmod.invalidSymbolic"); }
    });
    section.querySelectorAll("[data-chmod-preset]").forEach(function (btn) {
      btn.addEventListener("click", function () { state = fromOctal(this.dataset.chmodPreset); render(); });
    });
    ["#chmod-copy-file", "#chmod-copy-dir"].forEach(function (sel) {
      section.querySelector(sel).addEventListener("click", function () {
        navigator.clipboard.writeText(this.textContent).then(function () {
          if (window.showCopyToast) window.showCopyToast(t("chmod.copied"));
        }).catch(function () {});
      });
    });
    render();
  }

  function buildCmdRows(rows) {
    return rows.map(function (r) {
      var searchData = escapeHtml(r.join(" ").toLowerCase());
      return '<tr data-search="' + searchData + '">' +
        '<td><code>' + escapeHtml(r[0]) + '</code></td>' +
        '<td>' + escapeHtml(r[1]) + '<br><span class="at-muted">' + escapeHtml(r[3]) + '</span></td>' +
        '<td data-copy="' + escapeHtml(r[2]) + '"><code>' + escapeHtml(r[2]) + '</code></td>' +
        '<td class="at-muted">' + escapeHtml(r[4]) + '</td>' +
        '</tr>';
    }).join("");
  }

  function buildCmdSection(tabId, rows) {
    return '<div class="at-search-wrap"><input id="lsearch-' + tabId + '" class="search-input" type="text" placeholder="' + t("linux.searchPlaceholder") + '"></div>' +
      '<div class="at-table-wrap"><table class="at-table"><thead><tr>' +
      '<th>' + t("terminal.cmd") + '</th><th>' + t("terminal.desc") + '</th><th>' + t("terminal.example") + '</th><th>' + t("terminal.note") + '</th>' +
      '</tr></thead><tbody>' + buildCmdRows(rows) + '</tbody></table></div>';
  }

  function buildLinksSection() {
    var isEn = document.documentElement.lang === "en";
    return DOC_GROUPS.map(function (group) {
      return '<div class="at-group-title">' + t(group.titleKey) + '</div>' +
        '<div class="at-table-wrap"><table class="at-table"><thead><tr>' +
        '<th>' + t("linux.linkName") + '</th><th>' + t("linux.linkDesc") + '</th>' +
        '</tr></thead><tbody>' +
        group.items.map(function (item) {
          return '<tr><td><a href="' + item.url + '" target="_blank" rel="noopener noreferrer">' + escapeHtml(item.name) + ' ↗</a></td><td class="at-muted">' + escapeHtml(isEn ? item.descEn : item.descZh) + '</td></tr>';
        }).join("") +
        '</tbody></table></div>';
    }).join("");
  }

  function init(parent) {
    var allRows = [];
    CMD_GROUPS.forEach(function (g) { allRows = allRows.concat(g.data); });

    var tabs = [{ id: "all", label: t("linux.tabAll") }]
      .concat(CMD_GROUPS.map(function (g) { return { id: g.id, label: t(g.i18n) }; }))
      .concat([{ id: "chmod", label: t("linux.tabChmod") }, { id: "links", label: t("linux.tabLinks") }]);

    var html = '<div class="b64-tool"><div class="b64-tabs">';
    tabs.forEach(function (tab, idx) {
      html += '<button type="button" class="b64-tab' + (idx === 0 ? " active" : "") + '" data-ltab="' + tab.id + '">' + tab.label + '</button>';
    });
    html += '</div>';
    html += '<div id="ltab-all" class="android-section">' + buildCmdSection("all", allRows) + '</div>';
    CMD_GROUPS.forEach(function (g) {
      html += '<div id="ltab-' + g.id + '" class="android-section hidden">' + buildCmdSection(g.id, g.data) + '</div>';
    });
    html += '<div id="ltab-chmod" class="android-section hidden">' + buildChmodHtml() + '</div>';
    html += '<div id="ltab-links" class="android-section hidden">' + buildLinksSection() + '</div>';
    html += '</div>';
    parent.innerHTML = html;

    function switchTab(id) {
      parent.querySelectorAll(".b64-tab[data-ltab]").forEach(function (btn) {
        btn.classList.toggle("active", btn.dataset.ltab === id);
      });
      parent.querySelectorAll(".android-section[id^='ltab-']").forEach(function (sec) {
        sec.classList.toggle("hidden", sec.id !== "ltab-" + id);
      });
    }

    parent.querySelectorAll(".b64-tab[data-ltab]").forEach(function (btn) {
      btn.addEventListener("click", function () { switchTab(this.dataset.ltab); });
    });

    parent.addEventListener("click", function (event) {
      if (event.target.closest("a")) return;
      var cell = event.target.closest("[data-copy]");
      if (!cell) return;
      navigator.clipboard.writeText(cell.dataset.copy).then(function () {
        if (window.showCopyToast) window.showCopyToast("✓ " + t("terminal.copied"));
      }).catch(function () {});
    });

    ["all"].concat(CMD_GROUPS.map(function (g) { return g.id; })).forEach(function (id) {
      var input = parent.querySelector("#lsearch-" + id);
      if (!input) return;
      input.addEventListener("input", function () {
        var q = this.value.trim().toLowerCase();
        parent.querySelectorAll("#ltab-" + id + " tbody tr").forEach(function (tr) {
          tr.style.display = q && !tr.dataset.search.includes(q) ? "none" : "";
        });
      });
    });

    bindChmod(parent.querySelector("#ltab-chmod"));

    var action = new URLSearchParams(window.location.search).get("action");
    var hash = (window.location.hash || "").replace("#", "");
    var resolved = HASH_ALIAS[hash] || hash;
    if (action === "chmod" || resolved === "chmod" || window.__toolSubpage === "chmod") switchTab("chmod");
    else if (resolved && (resolved === "links" || CMD_GROUPS.some(function (g) { return g.id === resolved; }))) switchTab(resolved);
    else if (action && (action === "links" || CMD_GROUPS.some(function (g) { return g.id === action; }))) switchTab(action);
  }

  return {
    init: init,
    fromOctal: fromOctal,
    fromSymbolic: fromSymbolic,
    toOctalAndSymbolic: toOctalAndSymbolic,
    _groups: CMD_GROUPS
  };
})();
