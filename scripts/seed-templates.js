const fs = require('fs');
const path = require('path');

const TEMPLATES_ROOT = path.join(__dirname, '..', 'templates');

const templates = [
    {
        id: 'blank',
        manifest: { name: 'Page blanche', category: 'base', entryPoint: 'index.html', variables: { title: { type: 'string', default: 'Page' } } },
        html: `<!DOCTYPE html>
<html lang="fr"><head><meta charset="UTF-8"><title>{{title}}</title>
<style>body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;margin:0;padding:32px;background:#f5f7fa;color:#1a2332}h1{margin-top:0}</style>
</head><body><h1>{{title}}</h1><p>Contenu de la page.</p></body></html>`,
    },
    {
        id: 'error',
        manifest: { name: 'Page d\'erreur', category: 'system', entryPoint: 'index.html', variables: { code: { type: 'string', default: '404' }, message: { type: 'string', default: 'Page non trouvée' } } },
        html: `<!DOCTYPE html>
<html lang="fr"><head><meta charset="UTF-8"><title>Erreur {{code}}</title>
<style>body{font-family:monospace;background:#0a0a0a;color:#e3ebf5;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;text-align:center}h1{font-size:6rem;color:#ff4444;margin:0}</style>
</head><body><div><h1>{{code}}</h1><p>{{message}}</p></div></body></html>`,
    },
    {
        id: 'corp-login',
        manifest: {
            name: 'Corporate Login', category: 'corporate', entryPoint: 'index.html',
            variables: {
                company_name: { type: 'string', default: 'Acme Corp', required: true },
                tagline: { type: 'string', default: 'Portail employé sécurisé' },
                login_action: { type: 'string', default: '/login' },
                submit_text: { type: 'string', default: 'Se connecter' },
                build_info: { type: 'string', default: 'v3.2.1 · build 20180314' },
                footer_text: { type: 'string', default: '© 2018 Acme Corp.' },
            },
        },
        html: `<!DOCTYPE html>
<html lang="fr"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{{company_name}} — Connexion</title>
<style>
*{box-sizing:border-box}body{margin:0;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;background:linear-gradient(135deg,#0a1628,#1a2d4d);min-height:100vh;display:flex;align-items:center;justify-content:center;color:#e3ebf5;padding:20px}
.card{background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08);border-radius:10px;padding:40px 32px;width:100%;max-width:380px;backdrop-filter:blur(8px)}
.brand{font-size:24px;font-weight:700;color:#fff;text-align:center;margin-bottom:8px;letter-spacing:-.5px}
.tagline{font-size:13px;color:#7f95b3;text-align:center;margin:0 0 32px}
form{display:flex;flex-direction:column;gap:16px}
label{font-size:12px;color:#95a9c4;display:flex;flex-direction:column;gap:6px;text-transform:uppercase;letter-spacing:.5px;font-weight:600}
input{padding:11px 14px;border:1px solid rgba(255,255,255,.1);background:rgba(0,0,0,.3);border-radius:6px;color:#fff;font-size:14px;font-family:inherit}
input:focus{outline:none;border-color:#4a90e2;background:rgba(0,0,0,.5)}
button{padding:12px;background:#4a90e2;color:#fff;border:none;border-radius:6px;font-size:14px;font-weight:600;cursor:pointer;margin-top:8px}
button:hover{background:#357abd}
.build{text-align:center;font-size:10px;color:#4a5a7a;margin:24px 0 0;font-family:monospace}
footer{text-align:center;font-size:11px;color:#4a5a7a;margin-top:24px}
</style></head>
<body><div class="card"><div class="brand">{{company_name}}</div><p class="tagline">{{tagline}}</p>
<form method="POST" action="{{login_action}}">
<label>Identifiant<input name="username" type="text" required></label>
<label>Mot de passe<input name="password" type="password" required></label>
<button type="submit">{{submit_text}}</button>
</form>
<p class="build">{{build_info}}</p></div>
<footer>{{footer_text}}</footer></body></html>`,
    },
    {
        id: 'corp-home',
        manifest: {
            name: 'Corporate Home', category: 'corporate', entryPoint: 'index.html',
            variables: {
                company_name: { type: 'string', default: 'Acme Corp', required: true },
                tagline: { type: 'string', default: 'Solutions d\'entreprise' },
                hero_title: { type: 'string', default: 'Construisons ensemble le futur' },
                hero_subtitle: { type: 'string', default: 'Acme Corp accompagne les entreprises dans leur transformation numérique.' },
                services_html: { type: 'html', default: '<div><h3>Conseil</h3><p>Stratégie digitale.</p></div><div><h3>Développement</h3><p>Applications métier.</p></div><div><h3>Infrastructure</h3><p>Cloud sécurisé.</p></div>' },
                about_html: { type: 'html', default: '<p>Fondée en 1998, Acme Corp compte 250 collaborateurs.</p>' },
                footer_text: { type: 'string', default: '© 2018 Acme Corp.' },
            },
        },
        html: `<!DOCTYPE html>
<html lang="fr"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{{company_name}} — {{tagline}}</title>
<style>
*{box-sizing:border-box}body{margin:0;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:#1a2332;background:#f5f7fa;line-height:1.6}
nav{background:#fff;border-bottom:1px solid #e1e7ef;position:sticky;top:0;z-index:100}
.nav-inner{max-width:1100px;margin:0 auto;padding:18px 24px;display:flex;justify-content:space-between;align-items:center}
.logo{font-size:20px;font-weight:700;color:#0a1628}
nav ul{list-style:none;margin:0;padding:0;display:flex;gap:32px}
nav a{color:#4a5a7a;text-decoration:none;font-size:14px;font-weight:500}
.hero{padding:120px 24px;text-align:center;background:linear-gradient(135deg,#0a1628,#1a2d4d);color:#fff}
.hero h1{font-size:48px;margin:0 0 16px;letter-spacing:-1px}
.hero p{font-size:18px;color:#a0b4cc;margin:0;max-width:600px;margin-left:auto;margin-right:auto}
.section{padding:80px 24px;max-width:1100px;margin:0 auto}
.section.alt{background:#fff;max-width:none}
.section.alt>*{max-width:1100px;margin-left:auto;margin-right:auto}
.section h2{font-size:32px;margin:0 0 32px}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:24px}
footer{background:#0a1628;color:#7f95b3;text-align:center;padding:40px 24px;font-size:13px}
</style></head>
<body>
<nav><div class="nav-inner"><span class="logo">{{company_name}}</span><ul><li><a href="#services">Services</a></li><li><a href="#about">À propos</a></li></ul></div></nav>
<header class="hero"><h1>{{hero_title}}</h1><p>{{hero_subtitle}}</p></header>
<section id="services" class="section"><h2>Nos Services</h2><div class="grid">{{{services_html}}}</div></section>
<section id="about" class="section alt"><h2>À propos</h2>{{{about_html}}}</section>
<footer><p>{{footer_text}}</p></footer>
</body></html>`,
    },
    {
        id: 'employee-directory',
        manifest: {
            name: 'Employee Directory', category: 'corporate', entryPoint: 'index.html',
            variables: {
                company_name: { type: 'string', default: 'Acme Corp' },
                total_count: { type: 'string', default: '3' },
                employees_html: { type: 'html', default: '<div class="emp"><div class="avatar">JD</div><h3>Jean Dupont</h3><p class="role">Directeur Technique</p><a class="email">j.dupont@acme.corp</a><span class="dept">IT</span></div><div class="emp"><div class="avatar">ML</div><h3>Marie Lambert</h3><p class="role">Responsable RH</p><a class="email">m.lambert@acme.corp</a><span class="dept">RH</span></div><div class="emp"><div class="avatar">PM</div><h3>Pierre Moreau</h3><p class="role">Chef de projet</p><a class="email">p.moreau@acme.corp</a><span class="dept">Delivery</span></div>' },
                footer_text: { type: 'string', default: '© 2018 Acme Corp.' },
            },
        },
        html: `<!DOCTYPE html>
<html lang="fr"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{{company_name}} — Annuaire</title>
<style>
*{box-sizing:border-box}body{margin:0;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;background:#f0f2f5;color:#1a2332;padding:32px 24px}
header{max-width:1200px;margin:0 auto 32px}
header h1{margin:0 0 4px;font-size:28px}
header p{margin:0 0 24px;color:#667}
.search{padding:16px;background:#fff;border-radius:8px;border:1px solid #e1e7ef;display:flex;justify-content:space-between;align-items:center}
.count{font-size:13px;color:#667}
.grid{max-width:1200px;margin:0 auto;display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:16px}
.emp{background:#fff;border:1px solid #e1e7ef;border-radius:8px;padding:20px;text-align:center}
.emp .avatar{width:64px;height:64px;border-radius:50%;background:#4a90e2;color:#fff;display:flex;align-items:center;justify-content:center;font-size:24px;font-weight:600;margin:0 auto 12px}
.emp h3{margin:0 0 4px;font-size:16px}
.emp .role{font-size:13px;color:#4a5a7a;margin:0 0 12px}
.emp .email{font-size:12px;color:#4a90e2;text-decoration:none;word-break:break-all}
.emp .dept{margin-top:12px;display:inline-block;padding:2px 8px;background:#e8f2ff;color:#357abd;border-radius:12px;font-size:11px;font-weight:600}
footer{text-align:center;margin-top:48px;font-size:12px;color:#889}
</style></head>
<body>
<header><h1>{{company_name}}</h1><p>Annuaire interne</p><div class="search"><span>Rechercher...</span><span class="count">{{total_count}} employés</span></div></header>
<main class="grid">{{{employees_html}}}</main>
<footer>{{footer_text}}</footer>
</body></html>`,
    },
    {
        id: 'social-profile',
        manifest: {
            name: 'Social Media Profile', category: 'social', entryPoint: 'index.html',
            variables: {
                platform_name: { type: 'string', default: 'SocialNet' },
                display_name: { type: 'string', default: 'Alice Martin' },
                username: { type: 'string', default: 'alice_m' },
                initials: { type: 'string', default: 'AM' },
                bio: { type: 'string', default: 'Ingénieure sécurité · passionnée de crypto' },
                posts_html: { type: 'html', default: '<div class="post"><div class="head"><div class="mini-avatar">AM</div><span class="name">Alice Martin</span><span class="handle">@alice_m · 2h</span></div><p class="body">Nouvelle conférence sécurité le mois prochain.</p></div>' },
            },
        },
        html: `<!DOCTYPE html>
<html lang="fr"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{{display_name}} (@{{username}}) — {{platform_name}}</title>
<style>
*{box-sizing:border-box}body{margin:0;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;background:#f5f8fa;color:#14171a}
.container{max-width:600px;margin:0 auto;background:#fff;min-height:100vh}
.banner{height:180px;background:linear-gradient(135deg,#1da1f2,#14171a)}
.profile{padding:20px;border-bottom:1px solid #e1e8ed;position:relative}
.avatar{width:100px;height:100px;border-radius:50%;background:#1da1f2;color:#fff;display:flex;align-items:center;justify-content:center;font-size:36px;font-weight:700;border:4px solid #fff;margin-top:-70px;margin-bottom:12px}
h1{margin:0;font-size:22px}
.handle{margin:2px 0 12px;color:#657786;font-size:14px}
.bio{margin:0 0 8px;line-height:1.4}
.post{padding:20px;border-bottom:1px solid #e1e8ed}
.head{display:flex;gap:12px;align-items:center;margin-bottom:8px}
.mini-avatar{width:40px;height:40px;border-radius:50%;background:#1da1f2;color:#fff;display:flex;align-items:center;justify-content:center;font-weight:600;font-size:14px}
.name{font-weight:700}
.body{margin:0;line-height:1.5}
</style></head>
<body><div class="container"><div class="banner"></div>
<div class="profile"><div class="avatar">{{initials}}</div><h1>{{display_name}}</h1><p class="handle">@{{username}}</p><p class="bio">{{bio}}</p></div>
<div class="posts">{{{posts_html}}}</div></div></body></html>`,
    },
    {
        id: 'blog-article',
        manifest: {
            name: 'Blog Article', category: 'blog', entryPoint: 'index.html',
            variables: {
                blog_name: { type: 'string', default: 'Le Blog Tech' },
                category: { type: 'string', default: 'Sécurité' },
                title: { type: 'string', default: 'Pourquoi votre mot de passe ne suffit plus' },
                author: { type: 'string', default: 'Marc Leroy' },
                date: { type: 'string', default: '12 mars 2018' },
                content_html: { type: 'html', default: '<p>Pendant des décennies, le mot de passe a été l\'unique rempart protégeant nos comptes.</p><p>Aujourd\'hui, cette approche montre ses limites.</p><h2>Les alternatives</h2><p>Les clés de sécurité matérielles de type FIDO2 offrent une protection inégalée.</p>' },
            },
        },
        html: `<!DOCTYPE html>
<html lang="fr"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{{title}} — {{blog_name}}</title>
<style>
*{box-sizing:border-box}body{margin:0;font-family:Georgia,serif;background:#faf8f3;color:#2a2520;line-height:1.7}
.wrap{max-width:720px;margin:0 auto;padding:32px 24px}
.site-head{padding-bottom:24px;border-bottom:1px solid #e0d8c8;margin-bottom:40px}
.brand{font-size:22px;font-weight:700;color:#2a2520;text-decoration:none;font-family:-apple-system,sans-serif}
.kicker{text-transform:uppercase;letter-spacing:2px;font-size:11px;color:#9b7f3f;margin:0 0 12px;font-weight:700;font-family:-apple-system,sans-serif}
h1{font-size:42px;line-height:1.15;margin:0 0 16px;letter-spacing:-.5px}
.meta{font-size:14px;color:#7d7568;margin:0 0 32px;font-family:-apple-system,sans-serif}
.content{font-size:19px}
.content p{margin:0 0 24px}
.content h2{font-size:28px;margin:40px 0 16px}
</style></head>
<body><div class="wrap"><header class="site-head"><a class="brand">{{blog_name}}</a></header>
<article><p class="kicker">{{category}}</p><h1>{{title}}</h1><p class="meta">Par <strong>{{author}}</strong> · {{date}}</p><div class="content">{{{content_html}}}</div></article>
</div></body></html>`,
    },
    {
        id: 'forum-thread',
        manifest: {
            name: 'Forum Thread', category: 'forum', entryPoint: 'index.html',
            variables: {
                forum_name: { type: 'string', default: 'ForumSec' },
                thread_title: { type: 'string', default: 'Comment sécuriser une PME ?' },
                reply_count: { type: 'string', default: '2' },
                posts_html: { type: 'html', default: '<div class="post"><div class="avatar">JD</div><div class="content"><div class="head"><strong>JeanD</strong><time>5h</time></div><p class="body">Quel budget minimum prévoir pour sécuriser une PME de 30 personnes ?</p></div></div><div class="post"><div class="avatar">ML</div><div class="content"><div class="head"><strong>MarieL</strong><time>4h</time></div><p class="body">Le strict minimum : antivirus pro, pare-feu, et surtout former les employés.</p></div></div>' },
            },
        },
        html: `<!DOCTYPE html>
<html lang="fr"><head><meta charset="UTF-8"><title>{{thread_title}} — {{forum_name}}</title>
<style>
*{box-sizing:border-box}body{margin:0;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;background:#e8ecf1;color:#1a2332;padding:24px}
.wrap{max-width:900px;margin:0 auto}
header{display:flex;justify-content:space-between;align-items:center;padding:16px 0;border-bottom:1px solid #c8d0db;margin-bottom:24px}
.brand{font-size:20px;font-weight:700}
h1{font-size:26px;margin:0 0 8px}
.meta{font-size:13px;color:#7a8698;margin:0 0 24px}
.posts{background:#fff;border:1px solid #c8d0db;border-radius:8px;overflow:hidden}
.post{padding:20px;display:flex;gap:16px;border-bottom:1px solid #e8ecf1}
.post:last-child{border-bottom:none}
.avatar{width:48px;height:48px;border-radius:4px;background:#357abd;color:#fff;display:flex;align-items:center;justify-content:center;font-weight:700;flex-shrink:0}
.content{flex:1}
.head{display:flex;justify-content:space-between;margin-bottom:6px;font-size:13px}
.body{margin:0;line-height:1.55;font-size:14px}
</style></head>
<body><div class="wrap"><header><span class="brand">{{forum_name}}</span></header>
<h1>{{thread_title}}</h1><p class="meta">{{reply_count}} réponses</p>
<div class="posts">{{{posts_html}}}</div></div></body></html>`,
    },
    {
        id: 'admin-panel',
        manifest: {
            name: 'Admin Panel', category: 'admin', entryPoint: 'index.html',
            variables: {
                panel_title: { type: 'string', default: 'ACME Admin' },
                user_name: { type: 'string', default: 'admin@acme' },
                version: { type: 'string', default: 'v2.4.7' },
                stats_html: { type: 'html', default: '<div class="stat"><div class="label">Utilisateurs</div><div class="value">1 248</div></div><div class="stat"><div class="label">Commandes</div><div class="value">86</div></div><div class="stat"><div class="label">Revenus</div><div class="value">12,4k€</div></div>' },
                table_rows_html: { type: 'html', default: '<tr><td>#1042</td><td>Jean Dupont</td><td><span class="badge ok">Payée</span></td><td>12/03/2018</td></tr><tr><td>#1041</td><td>Marie Lambert</td><td><span class="badge warn">En attente</span></td><td>12/03/2018</td></tr>' },
            },
        },
        html: `<!DOCTYPE html>
<html lang="fr"><head><meta charset="UTF-8"><title>{{panel_title}}</title>
<style>
*{box-sizing:border-box}body{margin:0;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;background:#0f1419;color:#cbd5e1;font-size:14px}
.layout{display:flex;min-height:100vh}
aside{width:220px;background:#0a0e14;padding:20px 0;border-right:1px solid #1f2937;display:flex;flex-direction:column}
.brand{padding:0 20px 20px;font-weight:700;color:#fff;font-size:16px;border-bottom:1px solid #1f2937}
aside nav{flex:1;padding:20px 0}
aside nav a{display:block;padding:10px 20px;color:#8899aa;text-decoration:none;font-size:13px}
aside nav a.active{background:#1a3a5c;color:#fff;border-left:3px solid #3b82f6}
.user{padding:16px 20px;border-top:1px solid #1f2937;font-size:12px;color:#6b7280}
main{flex:1;padding:24px}
header{display:flex;justify-content:space-between;margin-bottom:24px}
header h1{margin:0;font-size:22px;color:#fff}
.version{font-size:11px;color:#4b5563;font-family:monospace}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:16px;margin-bottom:24px}
.stat{background:#151b24;border:1px solid #1f2937;border-radius:8px;padding:20px}
.stat .label{font-size:12px;color:#6b7280;text-transform:uppercase;margin-bottom:8px}
.stat .value{font-size:28px;font-weight:700;color:#fff}
.panel{background:#151b24;border:1px solid #1f2937;border-radius:8px;padding:20px}
table{width:100%;border-collapse:collapse}
th{text-align:left;padding:8px 0;font-size:11px;color:#6b7280;text-transform:uppercase;border-bottom:1px solid #1f2937}
td{padding:12px 0;border-bottom:1px solid #1f2937;font-size:13px}
.badge{padding:2px 8px;border-radius:4px;font-size:11px;font-weight:600}
.badge.ok{background:#064e3b;color:#10b981}
.badge.warn{background:#78350f;color:#f59e0b}
</style></head>
<body><div class="layout"><aside><div class="brand">{{panel_title}}</div>
<nav><a class="active">Dashboard</a><a>Utilisateurs</a><a>Commandes</a></nav><div class="user">{{user_name}}</div></aside>
<main><header><h1>Dashboard</h1><span class="version">{{version}}</span></header>
<div class="stats">{{{stats_html}}}</div>
<div class="panel"><h2>Dernières commandes</h2><table><thead><tr><th>ID</th><th>Client</th><th>Statut</th><th>Date</th></tr></thead><tbody>{{{table_rows_html}}}</tbody></table></div>
</main></div></body></html>`,
    },
    {
        id: 'webmail',
        manifest: {
            name: 'Webmail', category: 'email', entryPoint: 'index.html',
            variables: {
                mail_title: { type: 'string', default: 'AcmeMail' },
                user_email: { type: 'string', default: 'j.dupont@acme.corp' },
                inbox_count: { type: 'string', default: '3' },
                mails_html: { type: 'html', default: '<li class="mail unread"><span class="from">Direction</span><span class="subject">Réunion stratégique lundi</span><span class="date">10:42</span></li><li class="mail"><span class="from">Support IT</span><span class="subject">Re: problème VPN</span><span class="date">Hier</span></li><li class="mail"><span class="from">Newsletter</span><span class="subject">Les 5 articles tech</span><span class="date">Lundi</span></li>' },
            },
        },
        html: `<!DOCTYPE html>
<html lang="fr"><head><meta charset="UTF-8"><title>{{mail_title}} — {{user_email}}</title>
<style>
*{box-sizing:border-box}body{margin:0;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;background:#fff;color:#1a2332;font-size:14px}
.layout{display:flex;min-height:100vh}
aside{width:220px;background:#f5f7fa;border-right:1px solid #e1e7ef;padding:16px 0;display:flex;flex-direction:column}
.logo{padding:0 20px 20px;font-weight:700;color:#357abd;font-size:18px}
.compose{margin:0 16px 16px;padding:10px;background:#357abd;color:#fff;border:none;border-radius:6px;font-weight:600;cursor:pointer}
aside nav a{display:block;padding:8px 12px;margin:0 8px;color:#4a5a7a;text-decoration:none;font-size:13px;border-radius:4px}
aside nav a.active{background:#e0e8f5;color:#357abd;font-weight:600}
.user{padding:16px 20px;border-top:1px solid #e1e7ef;font-size:11px;color:#7a8698;margin-top:auto}
main{flex:1}
main header{padding:20px 32px;border-bottom:1px solid #e1e7ef}
main header h1{margin:0;font-size:20px}
.mails{list-style:none;margin:0;padding:0}
.mail{display:flex;gap:16px;padding:16px 32px;border-bottom:1px solid #f0f2f5;cursor:pointer}
.mail.unread{background:#f0f7ff;font-weight:600}
.from{width:180px;flex-shrink:0;font-size:13px}
.subject{flex:1;font-size:13px}
.date{font-size:11px;color:#7a8698;width:80px;text-align:right}
</style></head>
<body><div class="layout"><aside><div class="logo">{{mail_title}}</div>
<button class="compose">Composer</button>
<nav><a class="active">Boîte de réception ({{inbox_count}})</a><a>Envoyés</a><a>Brouillons</a></nav>
<div class="user">{{user_email}}</div></aside>
<main><header><h1>Boîte de réception</h1></header><ul class="mails">{{{mails_html}}}</ul></main></div></body></html>`,
    },
    {
        id: 'wiki-docs',
        manifest: {
            name: 'Wiki / Documentation', category: 'docs', entryPoint: 'index.html',
            variables: {
                wiki_name: { type: 'string', default: 'AcmeWiki' },
                title: { type: 'string', default: 'Configuration VPN' },
                nav_html: { type: 'html', default: '<a>Accueil</a><a>Nouveautés</a><a>VPN</a><a>Serveurs</a>' },
                content_html: { type: 'html', default: '<p>La connexion au VPN se fait via OpenVPN.</p><h2>Prérequis</h2><ul><li>Compte AD</li><li>Certificat client</li></ul>' },
            },
        },
        html: `<!DOCTYPE html>
<html lang="fr"><head><meta charset="UTF-8"><title>{{title}} — {{wiki_name}}</title>
<style>
*{box-sizing:border-box}body{margin:0;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;background:#fff;color:#202122;font-size:14px;line-height:1.6}
.layout{display:flex;min-height:100vh}
aside{width:240px;background:#f8f9fa;border-right:1px solid #a2a9b1;padding:20px 0}
.logo{padding:0 20px 4px;font-weight:700;font-size:16px;color:#202122}
aside nav{padding:16px 0}
aside nav a{display:block;padding:6px 20px;color:#0645ad;text-decoration:none;font-size:13px}
main{flex:1;padding:32px 48px;max-width:900px}
h1{font-family:Georgia,serif;font-size:32px;font-weight:400;margin:0 0 8px;border-bottom:1px solid #a2a9b1;padding-bottom:12px}
.content h2{font-family:Georgia,serif;font-size:22px;font-weight:400;border-bottom:1px solid #eaecf0;padding-bottom:4px;margin-top:32px}
.content ul{padding-left:24px}
</style></head>
<body><div class="layout"><aside><div class="logo">{{wiki_name}}</div><nav>{{{nav_html}}}</nav></aside>
<main><article><h1>{{title}}</h1><div class="content">{{{content_html}}}</div></article></main></div></body></html>`,
    },
    {
        id: 'gov-portal',
        manifest: {
            name: 'Government Portal', category: 'government', entryPoint: 'index.html',
            variables: {
                ministry: { type: 'string', default: 'Ministère du Numérique' },
                hero_title: { type: 'string', default: 'Bienvenue sur le portail des services numériques' },
                services_html: { type: 'html', default: '<div class="service"><h3>Déclaration de revenus</h3><p>En ligne en quelques minutes.</p></div><div class="service"><h3>Changement d\'adresse</h3><p>Signalez votre nouvelle adresse.</p></div>' },
                footer_text: { type: 'string', default: '© 2018 République Française' },
            },
        },
        html: `<!DOCTYPE html>
<html lang="fr"><head><meta charset="UTF-8"><title>{{ministry}}</title>
<style>
*{box-sizing:border-box}body{margin:0;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:#1a2332;background:#fff;line-height:1.6}
.top{background:#fff;border-bottom:3px solid #003366}
.top-inner{max-width:1100px;margin:0 auto;padding:16px 24px;display:flex;justify-content:space-between;align-items:center}
.brand{font-size:16px;font-weight:700;color:#003366}
.top-nav a{color:#1a2332;text-decoration:none;margin-left:24px;font-size:13px}
.hero{background:#003366;color:#fff;padding:80px 24px;text-align:center}
.hero h1{margin:0;font-size:36px;font-weight:400;max-width:800px;margin-left:auto;margin-right:auto}
main{max-width:1100px;margin:0 auto;padding:60px 24px}
main h2{color:#003366;font-size:26px;font-weight:400;margin:0 0 24px;border-bottom:2px solid #e1e7ef;padding-bottom:8px}
.services{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:20px}
.service{border:1px solid #e1e7ef;border-radius:6px;padding:24px}
.service h3{margin:0 0 8px;font-size:17px;color:#003366}
footer{background:#f5f7fa;padding:40px 24px;text-align:center;font-size:13px;color:#7a8698;border-top:3px solid #003366}
</style></head>
<body><header class="top"><div class="top-inner"><span class="brand">{{ministry}}</span><nav class="top-nav"><a>Services</a><a>Actualités</a></nav></div></header>
<section class="hero"><h1>{{hero_title}}</h1></section>
<main><h2>Nos services</h2><div class="services">{{{services_html}}}</div></main>
<footer>{{footer_text}}</footer></body></html>`,
    },
    {
        id: 'leak-site',
        manifest: {
            name: 'Leak Site', category: 'leak', entryPoint: 'index.html',
            variables: {
                site_name: { type: 'string', default: 'LEAKS' },
                tagline: { type: 'string', default: '// information wants to be free //' },
                notice: { type: 'string', default: 'Documents authentifiés et vérifiés.' },
                leaks_html: { type: 'html', default: '<div class="leak"><h3>Projet Neptune</h3><p class="date">03/03/2018</p><p>Programme de surveillance massive.</p></div><div class="leak"><h3>Financement occulte</h3><p class="date">15/02/2018</p><p>Preuves de financement occulte.</p></div>' },
            },
        },
        html: `<!DOCTYPE html>
<html lang="fr"><head><meta charset="UTF-8"><title>{{site_name}}</title>
<style>
*{box-sizing:border-box}body{margin:0;font-family:"Courier New",monospace;background:#0a0a0a;color:#00ff41;min-height:100vh}
header{border-bottom:2px solid #00ff41;padding:40px 24px;text-align:center;background:linear-gradient(180deg,#0a0a0a,#001a00)}
header h1{margin:0;font-size:42px;letter-spacing:4px;text-shadow:0 0 10px #00ff41;text-transform:uppercase}
.tagline{color:#00aa33;margin:8px 0 0;font-size:14px}
main{max-width:900px;margin:0 auto;padding:32px 24px}
.notice{background:#1a0000;border:1px solid #ff0041;color:#ff6666;padding:16px;font-size:13px;margin:0 0 32px;text-align:center}
.leaks{display:flex;flex-direction:column;gap:16px}
.leak{border:1px solid #00aa33;padding:20px;background:#001a00}
.leak h3{margin:0 0 8px;color:#00ff41;font-size:18px;text-transform:uppercase;letter-spacing:2px}
.leak .date{color:#00aa33;font-size:12px;margin:0 0 8px}
.leak p{color:#00cc44;font-size:13px;margin:0}
</style></head>
<body><header><h1>{{site_name}}</h1><p class="tagline">{{tagline}}</p></header>
<main><p class="notice">{{notice}}</p><div class="leaks">{{{leaks_html}}}</div></main></body></html>`,
    },
];

function writeTemplate(tpl) {
    const dir = path.join(TEMPLATES_ROOT, tpl.id);
    if (fs.existsSync(dir)) {
        console.log(`  [skip] ${tpl.id} existe déjà`);
        return;
    }
    fs.mkdirSync(dir, { recursive: true });
    const config = {
        name: tpl.manifest.name,
        description: tpl.manifest.description || '',
        category: tpl.manifest.category || 'general',
        version: tpl.manifest.version || '1.0.0',
        entryPoint: tpl.manifest.entryPoint || 'index.html',
        variables: tpl.manifest.variables || {},
    };
    fs.writeFileSync(path.join(dir, 'template.config.json'), JSON.stringify(config, null, 2));
    fs.writeFileSync(path.join(dir, 'index.html'), tpl.html);
    console.log(`  [new]  ${tpl.id}`);
}

if (!fs.existsSync(TEMPLATES_ROOT)) fs.mkdirSync(TEMPLATES_ROOT, { recursive: true });

console.log(`Création de ${templates.length} templates dans ${TEMPLATES_ROOT}...`);
for (const tpl of templates) writeTemplate(tpl);
console.log('Terminé.');