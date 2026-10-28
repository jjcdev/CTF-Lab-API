const models = require('../models');
const { generateId, PREFIXES } = require('../lib/ids');
const { NotFoundError, ValidationError } = require('../lib/errors');

const SYSTEM_TEMPLATES = [
    {
        id: 'tpl-login', name: 'Page de connexion', category: 'auth', is_system: true,
        html_template: '<!DOCTYPE html><html><head><title>{{title}}</title></head><body><form method="POST" action="/login"><input name="username" placeholder="Utilisateur"><input name="password" type="password" placeholder="Mot de passe"><button type="submit">Connexion</button></form></body></html>',
        css_template: 'body{font-family:sans-serif;max-width:400px;margin:50px auto}input{display:block;width:100%;margin:10px 0;padding:8px}',
        variables_schema_json: { title: { type: 'string', default: 'Connexion' } },
    },
    {
        id: 'tpl-dashboard', name: 'Tableau de bord', category: 'app', is_system: true,
        html_template: '<!DOCTYPE html><html><head><title>{{title}}</title></head><body><header>{{title}}</header><main>{{{content}}}</main></body></html>',
        css_template: 'header{background:#333;color:#fff;padding:1rem}main{padding:2rem}',
        variables_schema_json: { title: { type: 'string', default: 'Dashboard' }, content: { type: 'html', default: '<p>Contenu</p>' } },
    },
    {
        id: 'tpl-file-listing', name: 'Liste de fichiers', category: 'files', is_system: true,
        html_template: '<!DOCTYPE html><html><head><title>{{title}}</title></head><body><h1>{{title}}</h1><ul>{{{files}}}</ul></body></html>',
        css_template: 'ul{list-style:none;padding:0}li{padding:8px;border-bottom:1px solid #ccc}',
        variables_schema_json: { title: { type: 'string', default: 'Fichiers' }, files: { type: 'html', default: '<li>fichier.txt</li>' } },
    },
    {
        id: 'tpl-error', name: 'Page d\'erreur', category: 'system', is_system: true,
        html_template: '<!DOCTYPE html><html><head><title>Erreur {{code}}</title></head><body><h1>{{code}}</h1><p>{{message}}</p></body></html>',
        css_template: 'body{text-align:center;padding:50px}h1{font-size:4rem;color:#c00}',
        variables_schema_json: { code: { type: 'string', default: '404' }, message: { type: 'string', default: 'Page non trouvée' } },
    },
    {
        id: 'tpl-blank', name: 'Page blanche', category: 'base', is_system: true,
        html_template: '<!DOCTYPE html><html><head><title>{{title}}</title></head><body>{{{content}}}</body></html>',
        css_template: '',
        variables_schema_json: { title: { type: 'string', default: 'Page' }, content: { type: 'html', default: '<p>Contenu</p>' } },
    },
    {
        id: 'tpl-corp-login',
        name: 'Corporate Login Portal',
        description: 'Portail de connexion employé d\'entreprise (thème sombre corporate)',
        category: 'corporate',
        is_system: true,
        html_template: `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{{company_name}} - Connexion</title>
</head>
<body>
<div class="wrap">
  <div class="card">
    <div class="brand">{{company_name}}</div>
    <p class="tagline">{{tagline}}</p>
    <form method="POST" action="{{login_action}}">
      <label>Identifiant<input name="username" type="text" required autocomplete="username"></label>
      <label>Mot de passe<input name="password" type="password" required autocomplete="current-password"></label>
      <button type="submit">{{submit_text}}</button>
    </form>
    <a class="link" href="#">{{forgot_text}}</a>
    <p class="build">{{build_info}}</p>
  </div>
  <footer>{{footer_text}}</footer>
</div>
</body>
</html>`,
        css_template: `*{box-sizing:border-box}
body{margin:0;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;background:linear-gradient(135deg,#0a1628,#1a2d4d);min-height:100vh;display:flex;align-items:center;justify-content:center;color:#e3ebf5;padding:20px}
.wrap{width:100%;max-width:380px}
.card{background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08);border-radius:10px;padding:40px 32px;backdrop-filter:blur(8px)}
.brand{font-size:24px;font-weight:700;color:#fff;text-align:center;margin-bottom:8px;letter-spacing:-.5px}
.tagline{font-size:13px;color:#7f95b3;text-align:center;margin:0 0 32px}
form{display:flex;flex-direction:column;gap:16px}
label{font-size:12px;color:#95a9c4;display:flex;flex-direction:column;gap:6px;text-transform:uppercase;letter-spacing:.5px;font-weight:600}
input{padding:11px 14px;border:1px solid rgba(255,255,255,.1);background:rgba(0,0,0,.3);border-radius:6px;color:#fff;font-size:14px;font-family:inherit;transition:border-color .15s}
input:focus{outline:none;border-color:#4a90e2;background:rgba(0,0,0,.5)}
button{padding:12px;background:#4a90e2;color:#fff;border:none;border-radius:6px;font-size:14px;font-weight:600;cursor:pointer;transition:background .15s;margin-top:8px}
button:hover{background:#357abd}
.build{text-align:center;font-size:10px;color:#4a5a7a;margin:24px 0 0;font-family:monospace}
.link{display:block;text-align:center;font-size:12px;color:#7f95b3;text-decoration:none;margin-top:20px}
.link:hover{color:#4a90e2}
footer{text-align:center;font-size:11px;color:#4a5a7a;margin-top:24px}`,
        js_template: '',
        variables_schema_json: {
            company_name: { type: 'string', default: 'Acme Corp' },
            tagline: { type: 'string', default: 'Portail employé sécurisé' },
            login_action: { type: 'string', default: '/login' },
            submit_text: { type: 'string', default: 'Se connecter' },
            forgot_text: { type: 'string', default: 'Mot de passe oublié ?' },
            build_info: { type: 'string', default: 'v3.2.1 · build 20180314' },
            footer_text: { type: 'string', default: '© 2018 Acme Corp. Tous droits réservés.' },
        },
    },
    {
        id: 'tpl-corp-home',
        name: 'Corporate Homepage',
        description: 'Site institutionnel public d\'entreprise',
        category: 'corporate',
        is_system: true,
        html_template: `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{{company_name}} - {{tagline}}</title>
<meta name="description" content="{{meta_description}}">
</head>
<body>
<nav>
  <div class="nav-inner">
    <span class="logo">{{company_name}}</span>
    <ul>
      <li><a href="#services">Services</a></li>
      <li><a href="#about">À propos</a></li>
      <li><a href="#contact">Contact</a></li>
    </ul>
  </div>
</nav>
<header class="hero">
  <h1>{{hero_title}}</h1>
  <p>{{hero_subtitle}}</p>
  <a class="cta" href="{{cta_link}}">{{cta_text}}</a>
</header>
<section id="services" class="section">
  <h2>Nos Services</h2>
  <div class="grid">{{{services_html}}}</div>
</section>
<section id="about" class="section alt">
  <h2>À propos</h2>
  <p>{{{about_html}}}</p>
</section>
<footer>
  <p>{{company_name}} — {{address}}</p>
  <p>{{footer_text}}</p>
</footer>
</body>
</html>`,
        css_template: `*{box-sizing:border-box}
body{margin:0;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:#1a2332;background:#f5f7fa;line-height:1.6}
nav{background:#fff;border-bottom:1px solid #e1e7ef;position:sticky;top:0;z-index:100}
.nav-inner{max-width:1100px;margin:0 auto;padding:18px 24px;display:flex;justify-content:space-between;align-items:center}
.logo{font-size:20px;font-weight:700;color:#0a1628}
nav ul{list-style:none;margin:0;padding:0;display:flex;gap:32px}
nav a{color:#4a5a7a;text-decoration:none;font-size:14px;font-weight:500}
nav a:hover{color:#0a1628}
.hero{padding:120px 24px;text-align:center;background:linear-gradient(135deg,#0a1628,#1a2d4d);color:#fff}
.hero h1{font-size:48px;margin:0 0 16px;letter-spacing:-1px}
.hero p{font-size:18px;color:#a0b4cc;margin:0 0 32px;max-width:600px;margin-left:auto;margin-right:auto}
.cta{display:inline-block;padding:14px 32px;background:#4a90e2;color:#fff;text-decoration:none;border-radius:6px;font-weight:600;transition:background .15s}
.cta:hover{background:#357abd}
.section{padding:80px 24px;max-width:1100px;margin:0 auto}
.section.alt{background:#fff;max-width:none;padding:80px 24px}
.section.alt > *{max-width:1100px;margin-left:auto;margin-right:auto}
.section h2{font-size:32px;margin:0 0 32px;letter-spacing:-.5px}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:24px}
footer{background:#0a1628;color:#7f95b3;text-align:center;padding:40px 24px;font-size:13px}
footer p{margin:4px 0}`,
        js_template: '',
        variables_schema_json: {
            company_name: { type: 'string', default: 'Acme Corp' },
            tagline: { type: 'string', default: 'Solutions d\'entreprise' },
            meta_description: { type: 'string', default: 'Acme Corp — solutions innovantes pour entreprises' },
            hero_title: { type: 'string', default: 'Construisons ensemble le futur' },
            hero_subtitle: { type: 'string', default: 'Acme Corp accompagne les entreprises dans leur transformation numérique depuis 1998.' },
            cta_text: { type: 'string', default: 'Découvrir nos services' },
            cta_link: { type: 'string', default: '#services' },
            services_html: { type: 'html', default: '<div><h3>Conseil</h3><p>Stratégie digitale et accompagnement.</p></div><div><h3>Développement</h3><p>Applications métiers sur mesure.</p></div><div><h3>Infrastructure</h3><p>Cloud et hébergement sécurisé.</p></div>' },
            about_html: { type: 'html', default: '<p>Fondée en 1998, Acme Corp est un acteur majeur du conseil et de l\'intégration. Nous comptons 250 collaborateurs répartis sur 3 pays.</p>' },
            address: { type: 'string', default: '42 rue de l\'Innovation, 75000 Paris' },
            footer_text: { type: 'string', default: '© 2018 Acme Corp. Tous droits réservés.' },
        },
    },
    {
        id: 'tpl-corp-directory',
        name: 'Employee Directory',
        description: 'Annuaire d\'employés avec fiches individuelles',
        category: 'corporate',
        is_system: true,
        html_template: `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{{company_name}} - Annuaire</title>
</head>
<body>
<header>
  <h1>{{company_name}}</h1>
  <p>{{subtitle}}</p>
  <div class="search">
    <input type="text" placeholder="{{search_placeholder}}" class="search-input">
    <span class="count">{{total_count}} employés</span>
  </div>
</header>
<main>
  <div class="grid">{{{employees_html}}}</div>
</main>
<footer>{{footer_text}}</footer>
</body>
</html>`,
        css_template: `*{box-sizing:border-box}
body{margin:0;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;background:#f0f2f5;color:#1a2332;padding:32px 24px}
header{max-width:1200px;margin:0 auto 32px}
header h1{margin:0 0 4px;font-size:28px}
header p{margin:0 0 24px;color:#667}
.search{display:flex;justify-content:space-between;align-items:center;gap:16px;padding:16px;background:#fff;border-radius:8px;border:1px solid #e1e7ef}
.search-input{flex:1;padding:10px 14px;border:1px solid #d0d7e0;border-radius:6px;font-size:14px}
.count{font-size:13px;color:#667}
main{max-width:1200px;margin:0 auto}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:16px}
.emp{background:#fff;border:1px solid #e1e7ef;border-radius:8px;padding:20px;text-align:center;transition:box-shadow .15s}
.emp:hover{box-shadow:0 4px 12px rgba(0,0,0,.08)}
.emp .avatar{width:64px;height:64px;border-radius:50%;background:#4a90e2;color:#fff;display:flex;align-items:center;justify-content:center;font-size:24px;font-weight:600;margin:0 auto 12px}
.emp h3{margin:0 0 4px;font-size:16px}
.emp .role{font-size:13px;color:#4a5a7a;margin:0 0 12px}
.emp .email{font-size:12px;color:#4a90e2;text-decoration:none;word-break:break-all}
.emp .dept{margin-top:12px;display:inline-block;padding:2px 8px;background:#e8f2ff;color:#357abd;border-radius:12px;font-size:11px;font-weight:600}
footer{max-width:1200px;margin:48px auto 0;text-align:center;font-size:12px;color:#889}`,
        js_template: '',
        variables_schema_json: {
            company_name: { type: 'string', default: 'Acme Corp' },
            subtitle: { type: 'string', default: 'Annuaire interne des collaborateurs' },
            search_placeholder: { type: 'string', default: 'Rechercher par nom, département...' },
            total_count: { type: 'string', default: '6' },
            employees_html: { type: 'html', default: '<div class="emp"><div class="avatar">JD</div><h3>Jean Dupont</h3><p class="role">Directeur Technique</p><a class="email" href="mailto:j.dupont@acme.corp">j.dupont@acme.corp</a><span class="dept">IT</span></div><div class="emp"><div class="avatar">ML</div><h3>Marie Lambert</h3><p class="role">Responsable RH</p><a class="email" href="mailto:m.lambert@acme.corp">m.lambert@acme.corp</a><span class="dept">RH</span></div><div class="emp"><div class="avatar">PM</div><h3>Pierre Moreau</h3><p class="role">Chef de projet</p><a class="email" href="mailto:p.moreau@acme.corp">p.moreau@acme.corp</a><span class="dept">Delivery</span></div>' },
            footer_text: { type: 'string', default: '© 2018 Acme Corp — Annuaire interne v2.1' },
        },
    },
    {
        id: 'tpl-social-profile',
        name: 'Social Media Profile',
        description: 'Profil de réseau social personnel',
        category: 'social',
        is_system: true,
        html_template: `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{{display_name}} (@{{username}}) — {{platform_name}}</title>
</head>
<body>
<div class="container">
  <div class="banner"></div>
  <div class="profile">
    <div class="avatar">{{initials}}</div>
    <div class="info">
      <h1>{{display_name}}</h1>
      <p class="handle">@{{username}}</p>
      <p class="bio">{{bio}}</p>
      <p class="meta">{{location}} · {{join_date}}</p>
    </div>
    <button class="follow-btn">Suivre</button>
  </div>
  <div class="stats">
    <div><strong>{{posts_count}}</strong> Posts</div>
    <div><strong>{{followers_count}}</strong> Abonnés</div>
    <div><strong>{{following_count}}</strong> Abonnements</div>
  </div>
  <div class="posts">{{{posts_html}}}</div>
</div>
</body>
</html>`,
        css_template: `*{box-sizing:border-box}
body{margin:0;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;background:#f5f8fa;color:#14171a}
.container{max-width:600px;margin:0 auto;background:#fff;min-height:100vh}
.banner{height:180px;background:linear-gradient(135deg,#1da1f2,#14171a)}
.profile{padding:20px;border-bottom:1px solid #e1e8ed;position:relative}
.avatar{width:100px;height:100px;border-radius:50%;background:#1da1f2;color:#fff;display:flex;align-items:center;justify-content:center;font-size:36px;font-weight:700;border:4px solid #fff;margin-top:-70px;margin-bottom:12px}
.info h1{margin:0;font-size:22px}
.handle{margin:2px 0 12px;color:#657786;font-size:14px}
.bio{margin:0 0 8px;line-height:1.4}
.meta{font-size:13px;color:#657786;margin:0}
.follow-btn{position:absolute;right:20px;top:20px;padding:8px 20px;background:#1da1f2;color:#fff;border:none;border-radius:20px;font-weight:600;cursor:pointer;font-size:14px}
.stats{display:flex;padding:16px 20px;border-bottom:1px solid #e1e8ed;gap:24px;font-size:14px;color:#657786}
.stats strong{color:#14171a;font-weight:700;margin-right:4px}
.posts{padding:0}
.post{padding:20px;border-bottom:1px solid #e1e8ed}
.post .head{display:flex;gap:12px;align-items:center;margin-bottom:8px}
.post .head .mini-avatar{width:40px;height:40px;border-radius:50%;background:#1da1f2;color:#fff;display:flex;align-items:center;justify-content:center;font-weight:600;font-size:14px}
.post .head .name{font-weight:700}
.post .head .handle{color:#657786;font-weight:400;margin-left:4px;font-size:14px}
.post .body{margin:0;line-height:1.5}
.post .time{margin:8px 0 0;font-size:13px;color:#657786}`,
        js_template: '',
        variables_schema_json: {
            platform_name: { type: 'string', default: 'SocialNet' },
            display_name: { type: 'string', default: 'Alice Martin' },
            username: { type: 'string', default: 'alice_m' },
            initials: { type: 'string', default: 'AM' },
            bio: { type: 'string', default: 'Ingénieure sécurité · passionnée de crypto et de rando 🏔' },
            location: { type: 'string', default: 'Paris, France' },
            join_date: { type: 'string', default: 'Inscrite en mars 2015' },
            posts_count: { type: 'string', default: '482' },
            followers_count: { type: 'string', default: '1240' },
            following_count: { type: 'string', default: '318' },
            posts_html: { type: 'html', default: '<div class="post"><div class="head"><div class="mini-avatar">AM</div><span class="name">Alice Martin</span><span class="handle">@alice_m · 2h</span></div><p class="body">Nouvelle conférence sur la sécurité des systèmes industriels le mois prochain à Lille. Qui y va ?</p></div><div class="post"><div class="head"><div class="mini-avatar">AM</div><span class="name">Alice Martin</span><span class="handle">@alice_m · 1j</span></div><p class="body">Rappel : un mot de passe unique par service, c\'est la base. Utilisez un gestionnaire.</p></div>' },
        },
    },
    {
        id: 'tpl-blog-article',
        name: 'Blog Article',
        description: 'Article de blog avec auteur et métadonnées',
        category: 'blog',
        is_system: true,
        html_template: `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{{title}} — {{blog_name}}</title>
<meta name="author" content="{{author}}">
<meta name="description" content="{{excerpt}}">
</head>
<body>
<div class="wrap">
  <header class="site-head">
    <a href="/" class="brand">{{blog_name}}</a>
  </header>
  <article>
    <p class="kicker">{{category}}</p>
    <h1>{{title}}</h1>
    <p class="meta">Par <strong>{{author}}</strong> · <time>{{date}}</time> · {{read_time}} min de lecture</p>
    <div class="content">{{{content_html}}}</div>
    <div class="tags">{{{tags_html}}}</div>
    <div class="author-box">
      <strong>{{author}}</strong>
      <p>{{author_bio}}</p>
    </div>
  </article>
  <footer>{{footer_text}}</footer>
</div>
</body>
</html>`,
        css_template: `*{box-sizing:border-box}
body{margin:0;font-family:Georgia,"Times New Roman",serif;background:#faf8f3;color:#2a2520;line-height:1.7}
.wrap{max-width:720px;margin:0 auto;padding:32px 24px}
.site-head{padding-bottom:24px;border-bottom:1px solid #e0d8c8;margin-bottom:40px}
.brand{font-size:22px;font-weight:700;color:#2a2520;text-decoration:none;font-family:-apple-system,sans-serif}
.kicker{text-transform:uppercase;letter-spacing:2px;font-size:11px;color:#9b7f3f;margin:0 0 12px;font-family:-apple-system,sans-serif;font-weight:700}
h1{font-size:42px;line-height:1.15;margin:0 0 16px;letter-spacing:-.5px}
.meta{font-size:14px;color:#7d7568;margin:0 0 32px;font-family:-apple-system,sans-serif}
.content{font-size:19px}
.content p{margin:0 0 24px}
.content h2{font-size:28px;margin:40px 0 16px}
.content blockquote{border-left:3px solid #9b7f3f;padding-left:20px;margin:24px 0;font-style:italic;color:#5a4f3f}
.tags{display:flex;flex-wrap:wrap;gap:8px;margin:32px 0;font-family:-apple-system,sans-serif}
.tags a{padding:4px 12px;background:#efe7d3;color:#7d5f1f;border-radius:12px;text-decoration:none;font-size:12px}
.author-box{margin-top:40px;padding:24px;background:#fff;border:1px solid #e0d8c8;border-radius:8px;font-family:-apple-system,sans-serif}
.author-box strong{display:block;margin-bottom:8px}
.author-box p{margin:0;color:#5a4f3f;font-size:14px}
footer{text-align:center;margin-top:64px;padding-top:24px;border-top:1px solid #e0d8c8;font-size:13px;color:#9b9285;font-family:-apple-system,sans-serif}`,
        js_template: '',
        variables_schema_json: {
            blog_name: { type: 'string', default: 'Le Blog Tech' },
            category: { type: 'string', default: 'Sécurité' },
            title: { type: 'string', default: 'Pourquoi votre mot de passe ne suffit plus' },
            author: { type: 'string', default: 'Marc Leroy' },
            date: { type: 'string', default: '12 mars 2018' },
            read_time: { type: 'string', default: '6' },
            excerpt: { type: 'string', default: 'Authentification à deux facteurs, biométrie, clés de sécurité : état des lieux des méthodes d\'authentification modernes.' },
            content_html: { type: 'html', default: '<p>Pendant des décennies, le mot de passe a été l\'unique rempart protégeant nos comptes. Aujourd\'hui, cette approche montre ses limites face à des attaques de plus en plus sophistiquées.</p><p>Le vol de base de données, le phishing ciblé et les attaques par force brute rendent les mots de passe simples inopérants. Les entreprises doivent repenser leur stratégie d\'authentification.</p><h2>Les alternatives</h2><p>Les clés de sécurité matérielles de type FIDO2 offrent une protection inégalée contre le phishing, tandis que l\'authentification à deux facteurs par application reste le strict minimum.</p>' },
            tags_html: { type: 'html', default: '<a href="#">sécurité</a><a href="#">authentification</a><a href="#">2FA</a>' },
            author_bio: { type: 'string', default: 'Marc Leroy est consultant en sécurité informatique depuis 10 ans. Il accompagne les entreprises dans la mise en place de politiques de sécurité robustes.' },
            footer_text: { type: 'string', default: '© 2018 Le Blog Tech — Tous droits réservés' },
        },
    },
    {
        id: 'tpl-forum-thread',
        name: 'Forum Thread',
        description: 'Discussion de forum avec posts et réponses',
        category: 'forum',
        is_system: true,
        html_template: `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{{thread_title}} — {{forum_name}}</title>
</head>
<body>
<div class="wrap">
  <header>
    <a href="/" class="brand">{{forum_name}}</a>
    <p class="breadcrumb">{{category}} › {{thread_title}}</p>
  </header>
  <h1>{{thread_title}}</h1>
  <p class="meta">{{reply_count}} réponses · Dernière activité {{last_activity}}</p>
  <div class="posts">{{{posts_html}}}</div>
  <div class="reply-box">
    <h3>Répondre</h3>
    <textarea placeholder="Votre message..." rows="4"></textarea>
    <button>Publier</button>
  </div>
  <footer>{{footer_text}}</footer>
</div>
</body>
</html>`,
        css_template: `*{box-sizing:border-box}
body{margin:0;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;background:#e8ecf1;color:#1a2332;padding:24px}
.wrap{max-width:900px;margin:0 auto}
header{display:flex;justify-content:space-between;align-items:center;padding:16px 0;border-bottom:1px solid #c8d0db;margin-bottom:24px}
.brand{font-size:20px;font-weight:700;color:#1a2332;text-decoration:none}
.breadcrumb{font-size:12px;color:#7a8698;margin:0}
h1{font-size:26px;margin:0 0 8px}
.meta{font-size:13px;color:#7a8698;margin:0 0 24px}
.posts{background:#fff;border:1px solid #c8d0db;border-radius:8px;overflow:hidden}
.post{padding:20px;display:flex;gap:16px;border-bottom:1px solid #e8ecf1}
.post:last-child{border-bottom:none}
.post .avatar{width:48px;height:48px;border-radius:4px;background:#357abd;color:#fff;display:flex;align-items:center;justify-content:center;font-weight:700;flex-shrink:0}
.post .content{flex:1}
.post .head{display:flex;justify-content:space-between;margin-bottom:6px;font-size:13px}
.post .head strong{color:#1a2332}
.post .head time{color:#7a8698}
.post .body{margin:0;line-height:1.55;font-size:14px}
.reply-box{margin-top:24px;background:#fff;border:1px solid #c8d0db;border-radius:8px;padding:20px}
.reply-box h3{margin:0 0 12px;font-size:16px}
.reply-box textarea{width:100%;padding:12px;border:1px solid #c8d0db;border-radius:6px;font-family:inherit;font-size:14px;resize:vertical;margin-bottom:12px}
.reply-box button{padding:10px 20px;background:#357abd;color:#fff;border:none;border-radius:6px;font-weight:600;cursor:pointer}
footer{text-align:center;font-size:12px;color:#889;margin-top:32px}`,
        js_template: '',
        variables_schema_json: {
            forum_name: { type: 'string', default: 'ForumSec' },
            category: { type: 'string', default: 'Général' },
            thread_title: { type: 'string', default: 'Comment sécuriser une PME avec un budget limité ?' },
            reply_count: { type: 'string', default: '3' },
            last_activity: { type: 'string', default: 'il y a 2 heures' },
            posts_html: { type: 'html', default: '<div class="post"><div class="avatar">JD</div><div class="content"><div class="head"><strong>JeanD</strong><time>Il y a 5h</time></div><p class="body">Bonjour à tous, je travaille dans une PME de 30 salariés et on nous demande de renforcer notre sécurité. Quel budget minimum faudrait-il prévoir ?</p></div></div><div class="post"><div class="avatar">ML</div><div class="content"><div class="head"><strong>MarieL</strong><time>Il y a 4h</time></div><p class="body">Le strict minimum : un antivirus pro, un pare-feu, et surtout former les employés. Le facteur humain reste la principale faille.</p></div></div><div class="post"><div class="avatar">PM</div><div class="content"><div class="head"><strong>PierreM</strong><time>Il y a 2h</time></div><p class="body">+1 pour la formation. On a eu un ransomware l\'an dernier, c\'est un employé qui a cliqué sur une pièce jointe douteuse.</p></div></div>' },
            footer_text: { type: 'string', default: 'ForumSec © 2018' },
        },
    },
    {
        id: 'tpl-admin-panel',
        name: 'Admin Panel',
        description: 'Interface d\'administration avec sidebar et dashboard',
        category: 'admin',
        is_system: true,
        html_template: `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{{panel_title}}</title>
</head>
<body>
<div class="layout">
  <aside>
    <div class="brand">{{panel_title}}</div>
    <nav>
      <a href="#" class="active">Dashboard</a>
      <a href="#">Utilisateurs</a>
      <a href="#">Commandes</a>
      <a href="#">Produits</a>
      <a href="#">Rapports</a>
      <a href="#">Paramètres</a>
    </nav>
    <div class="user">{{user_name}}</div>
  </aside>
  <main>
    <header>
      <h1>{{page_title}}</h1>
      <span class="version">{{version}}</span>
    </header>
    <div class="stats">{{{stats_html}}}</div>
    <div class="panel">
      <h2>{{table_title}}</h2>
      <table>
        <thead><tr><th>ID</th><th>Nom</th><th>Statut</th><th>Date</th></tr></thead>
        <tbody>{{{table_rows_html}}}</tbody>
      </table>
    </div>
  </main>
</div>
</body>
</html>`,
        css_template: `*{box-sizing:border-box}
body{margin:0;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;background:#0f1419;color:#cbd5e1;font-size:14px}
.layout{display:flex;min-height:100vh}
aside{width:220px;background:#0a0e14;padding:20px 0;border-right:1px solid #1f2937;display:flex;flex-direction:column}
.brand{padding:0 20px 20px;font-weight:700;color:#fff;font-size:16px;border-bottom:1px solid #1f2937}
aside nav{flex:1;padding:20px 0}
aside nav a{display:block;padding:10px 20px;color:#8899aa;text-decoration:none;font-size:13px;transition:.15s}
aside nav a:hover{background:#151b24;color:#fff}
aside nav a.active{background:#1a3a5c;color:#fff;border-left:3px solid #3b82f6}
.user{padding:16px 20px;border-top:1px solid #1f2937;font-size:12px;color:#6b7280}
main{flex:1;padding:24px}
header{display:flex;justify-content:space-between;align-items:center;margin-bottom:24px}
header h1{margin:0;font-size:22px;color:#fff}
.version{font-size:11px;color:#4b5563;font-family:monospace}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:16px;margin-bottom:24px}
.stat{background:#151b24;border:1px solid #1f2937;border-radius:8px;padding:20px}
.stat .label{font-size:12px;color:#6b7280;text-transform:uppercase;letter-spacing:.5px;margin-bottom:8px}
.stat .value{font-size:28px;font-weight:700;color:#fff}
.panel{background:#151b24;border:1px solid #1f2937;border-radius:8px;padding:20px}
.panel h2{margin:0 0 16px;font-size:16px;color:#fff}
table{width:100%;border-collapse:collapse}
th{text-align:left;padding:8px 0;font-size:11px;color:#6b7280;text-transform:uppercase;letter-spacing:.5px;border-bottom:1px solid #1f2937}
td{padding:12px 0;border-bottom:1px solid #1f2937;font-size:13px}
.badge{padding:2px 8px;border-radius:4px;font-size:11px;font-weight:600}
.badge.ok{background:#064e3b;color:#10b981}
.badge.warn{background:#78350f;color:#f59e0b}
.badge.err{background:#7f1d1d;color:#ef4444}`,
        js_template: '',
        variables_schema_json: {
            panel_title: { type: 'string', default: 'ACME Admin' },
            user_name: { type: 'string', default: 'admin@acme' },
            page_title: { type: 'string', default: 'Dashboard' },
            version: { type: 'string', default: 'v2.4.7' },
            stats_html: { type: 'html', default: '<div class="stat"><div class="label">Utilisateurs</div><div class="value">1 248</div></div><div class="stat"><div class="label">Commandes</div><div class="value">86</div></div><div class="stat"><div class="label">Revenus</div><div class="value">12,4k€</div></div><div class="stat"><div class="label">Tickets</div><div class="value">7</div></div>' },
            table_title: { type: 'string', default: 'Dernières commandes' },
            table_rows_html: { type: 'html', default: '<tr><td>#1042</td><td>Jean Dupont</td><td><span class="badge ok">Payée</span></td><td>12/03/2018</td></tr><tr><td>#1041</td><td>Marie Lambert</td><td><span class="badge warn">En attente</span></td><td>12/03/2018</td></tr><tr><td>#1040</td><td>Pierre Moreau</td><td><span class="badge err">Annulée</span></td><td>11/03/2018</td></tr>' },
        },
    },
    {
        id: 'tpl-webmail',
        name: 'Webmail Client',
        description: 'Client mail web avec liste de messages',
        category: 'email',
        is_system: true,
        html_template: `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="UTF-8">
<title>{{mail_title}} — {{user_email}}</title>
</head>
<body>
<div class="layout">
  <aside>
    <div class="logo">{{mail_title}}</div>
    <button class="compose">Composer</button>
    <nav>
      <a class="active">Boîte de réception ({{inbox_count}})</a>
      <a>Envoyés</a>
      <a>Brouillons</a>
      <a>Spam</a>
      <a>Corbeille</a>
    </nav>
    <div class="user">{{user_email}}</div>
  </aside>
  <main>
    <header>
      <h1>Boîte de réception</h1>
      <span class="search">Rechercher dans les mails</span>
    </header>
    <ul class="mails">{{{mails_html}}}</ul>
  </main>
</div>
</body>
</html>`,
        css_template: `*{box-sizing:border-box}
body{margin:0;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;background:#fff;color:#1a2332;font-size:14px}
.layout{display:flex;min-height:100vh}
aside{width:220px;background:#f5f7fa;border-right:1px solid #e1e7ef;padding:16px 0;display:flex;flex-direction:column}
.logo{padding:0 20px 20px;font-weight:700;color:#357abd;font-size:18px}
.compose{margin:0 16px 16px;padding:10px;background:#357abd;color:#fff;border:none;border-radius:6px;font-weight:600;cursor:pointer;font-size:13px}
aside nav{flex:1;padding:0 8px}
aside nav a{display:block;padding:8px 12px;color:#4a5a7a;text-decoration:none;font-size:13px;border-radius:4px;cursor:pointer}
aside nav a:hover{background:#e8ecf1}
aside nav a.active{background:#e0e8f5;color:#357abd;font-weight:600}
.user{padding:16px 20px;border-top:1px solid #e1e7ef;font-size:11px;color:#7a8698;word-break:break-all}
main{flex:1;padding:0}
main header{padding:20px 32px;border-bottom:1px solid #e1e7ef;display:flex;justify-content:space-between;align-items:center}
main header h1{margin:0;font-size:20px}
.search{font-size:12px;color:#9ba3b0;font-style:italic}
.mails{list-style:none;margin:0;padding:0}
.mail{display:flex;gap:16px;padding:16px 32px;border-bottom:1px solid #f0f2f5;cursor:pointer;transition:background .1s}
.mail:hover{background:#fafbfc}
.mail.unread{background:#f0f7ff;font-weight:600}
.mail .from{width:180px;flex-shrink:0;font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mail .subject{flex:1;font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mail .date{font-size:11px;color:#7a8698;width:80px;text-align:right}`,
        js_template: '',
        variables_schema_json: {
            mail_title: { type: 'string', default: 'AcmeMail' },
            user_email: { type: 'string', default: 'j.dupont@acme.corp' },
            inbox_count: { type: 'string', default: '5' },
            mails_html: { type: 'html', default: '<li class="mail unread"><span class="from">Direction</span><span class="subject">Réunion stratégique lundi 10h</span><span class="date">10:42</span></li><li class="mail unread"><span class="from">RH</span><span class="subject">Mise à jour de vos informations personnelles</span><span class="date">09:15</span></li><li class="mail"><span class="from">Support IT</span><span class="subject">Re: problème accès VPN</span><span class="date">Hier</span></li><li class="mail"><span class="from">Newsletter</span><span class="subject">Les 5 articles tech de la semaine</span><span class="date">Hier</span></li><li class="mail"><span class="from">Pierre Moreau</span><span class="subject">Déjeuner demain ?</span><span class="date">Lundi</span></li>' },
        },
    },
    {
        id: 'tpl-wiki-docs',
        name: 'Wiki / Documentation',
        description: 'Wiki interne avec sidebar de navigation et contenu',
        category: 'docs',
        is_system: true,
        html_template: `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="UTF-8">
<title>{{title}} — {{wiki_name}}</title>
</head>
<body>
<div class="layout">
  <aside>
    <div class="logo">{{wiki_name}}</div>
    <p class="subtitle">{{wiki_subtitle}}</p>
    <nav>{{{nav_html}}}</nav>
  </aside>
  <main>
    <div class="breadcrumb">Accueil / {{section}}</div>
    <article>
      <h1>{{title}}</h1>
      <p class="meta">Dernière modification {{last_edit}} par {{last_editor}}</p>
      <div class="content">{{{content_html}}}</div>
    </article>
    <footer>
      <a href="#">Éditer</a> · <a href="#">Historique</a> · <a href="#">Discussion</a>
    </footer>
  </main>
</div>
</body>
</html>`,
        css_template: `*{box-sizing:border-box}
body{margin:0;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;background:#fff;color:#202122;font-size:14px;line-height:1.6}
.layout{display:flex;min-height:100vh}
aside{width:240px;background:#f8f9fa;border-right:1px solid #a2a9b1;padding:20px 0}
.logo{padding:0 20px 4px;font-weight:700;font-size:16px;color:#202122}
.subtitle{padding:0 20px 20px;font-size:12px;color:#54595d;margin:0;border-bottom:1px solid #eaecf0}
aside nav{padding:16px 0}
aside nav a{display:block;padding:6px 20px;color:#0645ad;text-decoration:none;font-size:13px}
aside nav a:hover{background:#eaecf0}
aside nav .group{padding:12px 20px 4px;font-size:11px;color:#54595d;text-transform:uppercase;letter-spacing:.5px;font-weight:600}
main{flex:1;padding:32px 48px;max-width:900px}
.breadcrumb{font-size:12px;color:#54595d;margin-bottom:16px}
article h1{font-family:Georgia,serif;font-size:32px;font-weight:400;margin:0 0 8px;border-bottom:1px solid #a2a9b1;padding-bottom:12px}
.meta{font-size:12px;color:#54595d;margin:0 0 24px}
.content h2{font-family:Georgia,serif;font-size:22px;font-weight:400;border-bottom:1px solid #eaecf0;padding-bottom:4px;margin-top:32px}
.content ul{margin:0 0 16px;padding-left:24px}
.content code{background:#f8f9fa;border:1px solid #eaecf0;padding:2px 6px;border-radius:2px;font-size:13px;font-family:monospace}
.content pre{background:#f8f9fa;border:1px solid #eaecf0;padding:12px;border-radius:4px;overflow-x:auto}
footer{margin-top:32px;padding-top:16px;border-top:1px solid #eaecf0;font-size:12px}
footer a{color:#0645ad;text-decoration:none;margin-right:8px}`,
        js_template: '',
        variables_schema_json: {
            wiki_name: { type: 'string', default: 'AcmeWiki' },
            wiki_subtitle: { type: 'string', default: 'Base de connaissances interne' },
            section: { type: 'string', default: 'Infrastructure' },
            title: { type: 'string', default: 'Configuration du VPN' },
            last_edit: { type: 'string', default: 'le 10 mars 2018' },
            last_editor: { type: 'string', default: 'Jean Dupont' },
            nav_html: { type: 'html', default: '<div class="group">Général</div><a href="#">Accueil</a><a href="#">Nouveautés</a><a href="#">Aide</a><div class="group">Infrastructure</div><a href="#">VPN</a><a href="#">Serveurs</a><a href="#">Sauvegardes</a><div class="group">RH</div><a href="#">Congés</a><a href="#">Notes de frais</a>' },
            content_html: { type: 'html', default: '<p>La connexion au VPN de l\'entreprise se fait via le client OpenVPN fourni par le service informatique.</p><h2>Prérequis</h2><ul><li>Compte Active Directory valide</li><li>Certificat client installé</li><li>Client OpenVPN 2.4 minimum</li></ul><h2>Configuration</h2><p>Le fichier de configuration <code>acme.ovpn</code> est disponible sur le partage réseau à l\'adresse suivante :</p><pre>\\\\fileserver\\IT\\VPN\\acme.ovpn</pre><h2>En cas de problème</h2><p>Contactez le support : <code>support@acme.corp</code></p>' },
        },
    },
    {
        id: 'tpl-leak-site',
        name: 'Leak Site',
        description: 'Site de fuite anonyme type WikiLeaks',
        category: 'leak',
        is_system: true,
        html_template: `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="UTF-8">
<title>{{site_name}}</title>
</head>
<body>
<header>
  <h1>{{site_name}}</h1>
  <p class="tagline">{{tagline}}</p>
</header>
<main>
  <p class="notice">{{notice}}</p>
  <div class="leaks">{{{leaks_html}}}</div>
</main>
<footer>
  <p>{{footer_text}}</p>
</footer>
</body>
</html>`,
        css_template: `*{box-sizing:border-box}
body{margin:0;font-family:"Courier New",monospace;background:#0a0a0a;color:#00ff41;min-height:100vh}
header{border-bottom:2px solid #00ff41;padding:40px 24px;text-align:center;background:linear-gradient(180deg,#0a0a0a,#001a00)}
header h1{margin:0;font-size:42px;letter-spacing:4px;text-shadow:0 0 10px #00ff41;text-transform:uppercase}
.tagline{color:#00aa33;margin:8px 0 0;font-size:14px}
main{max-width:900px;margin:0 auto;padding:32px 24px}
.notice{background:#1a0000;border:1px solid #ff0041;color:#ff6666;padding:16px;font-size:13px;margin:0 0 32px;text-align:center}
.leaks{display:flex;flex-direction:column;gap:16px}
.leak{border:1px solid #00aa33;padding:20px;background:#001a00;transition:box-shadow .15s}
.leak:hover{box-shadow:0 0 20px rgba(0,255,65,.3)}
.leak h3{margin:0 0 8px;color:#00ff41;font-size:18px;text-transform:uppercase;letter-spacing:2px}
.leak .date{color:#00aa33;font-size:12px;margin:0 0 8px}
.leak .desc{color:#00cc44;font-size:13px;line-height:1.6;margin:0}
.leak .files{margin-top:12px;font-size:12px;color:#00aa33}
footer{text-align:center;padding:32px;color:#006622;font-size:12px;border-top:1px solid #004411}`,
        js_template: '',
        variables_schema_json: {
            site_name: { type: 'string', default: 'LEAKS' },
            tagline: { type: 'string', default: '// information wants to be free //' },
            notice: { type: 'string', default: 'Les documents publiés sur ce site sont authentifiés et vérifiés par nos soins. Toute utilisation est sous votre responsabilité.' },
            footer_text: { type: 'string', default: 'No copyright. No tracking. No logs.' },
            leaks_html: { type: 'html', default: '<div class="leak"><h3>Projet Neptune</h3><p class="date">Publié le 03/03/2018</p><p class="desc">Documents internes révélant un programme de surveillance massive des communications. 1247 fichiers exfiltrés.</p><span class="files">[1247 fichiers · 8.2 GB]</span></div><div class="leak"><h3>Financement occulte</h3><p class="date">Publié le 15/02/2018</p><p class="desc">Preuves de financement occulte de plusieurs organisations politiques par des groupes industriels.</p><span class="files">[89 fichiers · 340 MB]</span></div><div class="leak"><h3>Contrats militaires</h3><p class="date">Publié le 28/01/2018</p><p class="desc">Détails de contrats d\'armement signés sans appel d\'offres public entre 2014 et 2017.</p><span class="files">[312 fichiers · 1.8 GB]</span></div>' },
        },
    },
    {
        id: 'tpl-gov-portal',
        name: 'Government Portal',
        description: 'Portail de services publics gouvernementaux',
        category: 'government',
        is_system: true,
        html_template: `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{{ministry}} — {{tagline}}</title>
</head>
<body>
<header class="top">
  <div class="top-inner">
    <span class="brand">{{ministry}}</span>
    <nav class="top-nav">
      <a href="#">Services</a>
      <a href="#">Actualités</a>
      <a href="#">Aide</a>
      <a href="#">Contact</a>
    </nav>
  </div>
</header>
<section class="hero">
  <h1>{{hero_title}}</h1>
  <p>{{hero_subtitle}}</p>
</section>
<main>
  <h2>Nos services</h2>
  <div class="services">{{{services_html}}}</div>
  <h2>Actualités</h2>
  <div class="news">{{{news_html}}}</div>
</main>
<footer>
  <p>{{ministry}} — {{address}}</p>
  <p>{{footer_text}}</p>
</footer>
</body>
</html>`,
        css_template: `*{box-sizing:border-box}
body{margin:0;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:#1a2332;line-height:1.6;background:#fff}
.top{background:#fff;border-bottom:3px solid #003366}
.top-inner{max-width:1100px;margin:0 auto;padding:16px 24px;display:flex;justify-content:space-between;align-items:center}
.brand{font-size:16px;font-weight:700;color:#003366}
.top-nav a{color:#1a2332;text-decoration:none;margin-left:24px;font-size:13px}
.top-nav a:hover{color:#003366}
.hero{background:#003366;color:#fff;padding:80px 24px;text-align:center}
.hero h1{margin:0 0 12px;font-size:36px;font-weight:400;max-width:800px;margin-left:auto;margin-right:auto}
.hero p{margin:0;font-size:17px;color:#a8c4e0;max-width:600px;margin-left:auto;margin-right:auto}
main{max-width:1100px;margin:0 auto;padding:60px 24px}
main h2{color:#003366;font-size:26px;font-weight:400;margin:0 0 24px;padding-bottom:8px;border-bottom:2px solid #e1e7ef}
.services{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:20px;margin-bottom:60px}
.service{border:1px solid #e1e7ef;border-radius:6px;padding:24px;transition:border-color .15s}
.service:hover{border-color:#003366}
.service h3{margin:0 0 8px;font-size:17px;color:#003366}
.service p{margin:0;font-size:14px;color:#4a5a7a}
.news{display:flex;flex-direction:column;gap:16px}
.news-item{padding:20px 0;border-bottom:1px solid #e1e7ef}
.news-item:last-child{border-bottom:none}
.news-item .date{color:#7a8698;font-size:12px;margin-bottom:6px;text-transform:uppercase;letter-spacing:.5px}
.news-item h3{margin:0 0 6px;font-size:18px;color:#003366;font-weight:400}
.news-item p{margin:0;color:#4a5a7a;font-size:14px}
footer{background:#f5f7fa;padding:40px 24px;text-align:center;font-size:13px;color:#7a8698;border-top:3px solid #003366}
footer p{margin:4px 0}`,
        js_template: '',
        variables_schema_json: {
            ministry: { type: 'string', default: 'Ministère du Numérique' },
            tagline: { type: 'string', default: 'Services en ligne' },
            hero_title: { type: 'string', default: 'Bienvenue sur le portail des services numériques' },
            hero_subtitle: { type: 'string', default: 'Accédez à l\'ensemble de vos démarches administratives en ligne, 24h/24 et 7j/7.' },
            services_html: { type: 'html', default: '<div class="service"><h3>Déclaration de revenus</h3><p>Effectuez votre déclaration en ligne en quelques minutes.</p></div><div class="service"><h3>Changement d\'adresse</h3><p>Signalez votre nouvelle adresse à toutes les administrations.</p></div><div class="service"><h3>Renouvellement de documents</h3><p>Carte d\'identité, passeport, permis de conduire.</p></div><div class="service"><h3>Aides sociales</h3><p>Simulez et demandez vos aides en ligne.</p></div>' },
            news_html: { type: 'html', default: '<div class="news-item"><p class="date">12 mars 2018</p><h3>Ouverture du service de déclaration en ligne</h3><p>La campagne de déclaration des revenus 2017 est désormais ouverte. Vous pouvez accéder au service dès maintenant.</p></div><div class="news-item"><p class="date">05 mars 2018</p><h3>Maintenance planifiée</h3><p>Une maintenance est prévue le 18 mars de 2h à 6h. Certains services pourraient être indisponibles.</p></div>' },
            address: { type: 'string', default: '42 avenue de la République, 75000 Paris' },
            footer_text: { type: 'string', default: '© 2018 République Française · Mentions légales · Accessibilité' },
        },
    },
];

async function seedSystemTemplates() {
    // for (const tpl of SYSTEM_TEMPLATES) {
    //     const existing = await models.SiteTemplate.findByPk(tpl.id);
    //     if (existing) {
    //         await existing.update({
    //             name: tpl.name,
    //             description: tpl.description,
    //             category: tpl.category,
    //             html_template: tpl.html_template,
    //             css_template: tpl.css_template,
    //             js_template: tpl.js_template || '',
    //             variables_schema_json: tpl.variables_schema_json,
    //             is_system: true,
    //         });
    //     } else {
    //         await models.SiteTemplate.create(tpl);
    //     }
    // }
    return
}

async function listTemplates() {
    const templates = await models.SiteTemplate.findAll({ order: [['is_system', 'DESC'], ['name', 'ASC']] });
    return templates.map(t => ({
        id: t.id,
        name: t.name,
        description: t.description,
        category: t.category,
        isSystem: t.is_system,
        variablesSchema: t.variables_schema_json,
        createdAt: t.created_at,
    }));
}

async function getTemplate(templateId) {
    const tpl = await models.SiteTemplate.findByPk(templateId);
    if (!tpl) throw new NotFoundError('Template');
    return {
        id: tpl.id,
        name: tpl.name,
        description: tpl.description,
        category: tpl.category,
        htmlTemplate: tpl.html_template,
        cssTemplate: tpl.css_template,
        jsTemplate: tpl.js_template,
        variablesSchema: tpl.variables_schema_json,
        isSystem: tpl.is_system,
    };
}

async function createTemplate({ name, description, category, htmlTemplate, cssTemplate, jsTemplate, variablesSchema }) {
    if (!name?.trim()) throw new ValidationError([{ field: 'name', message: 'Nom requis' }]);
    if (!htmlTemplate?.trim()) throw new ValidationError([{ field: 'htmlTemplate', message: 'Template HTML requis' }]);

    const id = generateId(PREFIXES.SITE_TEMPLATE);
    const tpl = await models.SiteTemplate.create({
        id, name: name.trim(), description, category,
        html_template: htmlTemplate,
        css_template: cssTemplate || '',
        js_template: jsTemplate || '',
        variables_schema_json: variablesSchema || null,
        is_system: false,
    });
    return tpl;
}

async function updateTemplate(templateId, updates) {
    const tpl = await models.SiteTemplate.findByPk(templateId);
    if (!tpl) throw new NotFoundError('Template');
    if (tpl.is_system) throw new ValidationError([{ field: 'id', message: 'Template système non modifiable' }]);

    const updatesDb = {};
    if (updates.name !== undefined) updatesDb.name = updates.name.trim();
    if (updates.description !== undefined) updatesDb.description = updates.description;
    if (updates.category !== undefined) updatesDb.category = updates.category;
    if (updates.htmlTemplate !== undefined) updatesDb.html_template = updates.htmlTemplate;
    if (updates.cssTemplate !== undefined) updatesDb.css_template = updates.cssTemplate;
    if (updates.jsTemplate !== undefined) updatesDb.js_template = updates.jsTemplate;
    if (updates.variablesSchema !== undefined) updatesDb.variables_schema_json = updates.variablesSchema;

    await tpl.update(updatesDb);
    return tpl;
}

async function deleteTemplate(templateId) {
    const tpl = await models.SiteTemplate.findByPk(templateId);
    if (!tpl) throw new NotFoundError('Template');
    if (tpl.is_system) throw new ValidationError([{ field: 'id', message: 'Template système non supprimable' }]);

    const sitesUsing = await models.Site.count({ where: { template_id: templateId } });
    if (sitesUsing > 0) throw new ValidationError([{ field: 'id', message: `Template utilisé par ${sitesUsing} site(s)` }]);

    await tpl.destroy();
    return { success: true };
}

module.exports = { seedSystemTemplates, listTemplates, getTemplate, createTemplate, updateTemplate, deleteTemplate };