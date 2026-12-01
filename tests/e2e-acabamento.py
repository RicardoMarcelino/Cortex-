# E2E Acabamento: cabeçalhos de segurança, e-mails autorizados, limite de links e Status do sistema.
import hashlib, secrets, subprocess, sys, urllib.parse, urllib.request, datetime
from playwright.sync_api import sync_playwright
BASE="http://localhost:3200"; SECRET="e2e-secret-e2e-secret-e2e-secret-1234"; OUT=sys.argv[1]; EMAIL="ricardo@teste.dev"
def psql(sql): return subprocess.run(["sudo","-u","postgres","psql","-q","-d","cortex_e2e","-tAc",sql],capture_output=True,text=True,check=True).stdout.strip().split("\n")[0]
def link():
    tok=secrets.token_hex(32); h=hashlib.sha256((tok+SECRET).encode()).hexdigest()
    exp=(datetime.datetime.now(datetime.UTC)+datetime.timedelta(minutes=10)).strftime("%Y-%m-%dT%H:%M:%SZ")
    psql(f"insert into auth_verification_tokens(identifier,token,expires) values ('{EMAIL}','{h}','{exp}')")
    return f"{BASE}/api/auth/callback/resend?"+urllib.parse.urlencode({"token":tok,"email":EMAIL,"callbackUrl":BASE+"/"})
ok=[]
def check(n,c): print(("  ✓ " if c else "  ✗ ")+n); ok.append(bool(c))

# 1) cabeçalhos
r=urllib.request.urlopen(BASE+"/entrar"); h={k.lower():v for k,v in r.headers.items()}
csp=h.get("content-security-policy","")
check("CSP presente: só scripts do próprio Cortex, sem iframe, sem plugins", "script-src 'self'" in csp and "frame-ancestors 'none'" in csp and "object-src 'none'" in csp and "unsafe-eval" not in csp)
check("COOP, Permissions-Policy (câmera e microfone só no Cortex) e nosniff", h.get("cross-origin-opener-policy")=="same-origin" and "geolocation=()" in h.get("permissions-policy","") and h.get("x-content-type-options")=="nosniff")
check("sem upgrade de HTTPS forçado fora da Vercel (local continua funcionando)", "upgrade-insecure-requests" not in csp)
sw=urllib.request.urlopen(BASE+"/sw.js"); check("service worker sem cache (atualiza na hora)", "no-cache" in (sw.headers.get("cache-control") or ""))

with sync_playwright() as p:
    b=p.chromium.launch(executable_path="/usr/bin/google-chrome"); errs=[]
    ctx=b.new_context(viewport={"width":1400,"height":950}, locale="pt-BR", timezone_id="America/Sao_Paulo"); pg=ctx.new_page()
    pg.on("console",lambda m: errs.append(m.text) if m.type=="error" else None)
    wait=lambda ms=900: (pg.wait_for_load_state("networkidle"), pg.wait_for_timeout(ms))

    # 2) e-mail fora da lista
    pg.goto(BASE+"/entrar"); wait()
    if pg.get_by_role("button",name="Pular").count(): pg.get_by_role("button",name="Pular").click()
    pg.fill("#email","intruso@hacker.dev"); pg.locator("form:has(#email) button[type=submit]").click()
    pg.wait_for_url("**error=NaoAutorizado**", timeout=15000); wait()
    check("e-mail fora da lista: recusado com aviso, sem criar token", "não tem acesso" in pg.inner_text("body") and psql("select count(*) from auth_verification_tokens where identifier='intruso@hacker.dev'")=="0")
    check("e nenhum usuário foi criado", psql("select count(*) from users where email='intruso@hacker.dev'")=="0")

    # 3) limite: 3 links ainda válidos para o mesmo e-mail → o 4º é recusado
    exp=(datetime.datetime.now(datetime.UTC)+datetime.timedelta(minutes=10)).strftime("%Y-%m-%dT%H:%M:%SZ")
    for i in range(3): psql(f"insert into auth_verification_tokens(identifier,token,expires) values ('{EMAIL}','limite{i}{secrets.token_hex(8)}','{exp}')")
    pg.goto(BASE+"/entrar"); wait()
    if pg.get_by_role("button",name="Pular").count(): pg.get_by_role("button",name="Pular").click()
    pg.fill("#email",EMAIL); pg.locator("form:has(#email) button[type=submit]").click()
    pg.wait_for_url("**error=MuitosPedidos**", timeout=15000); wait()
    check("4º pedido de link em seguida: 'Muitos pedidos', nada enviado", "Muitos pedidos" in pg.inner_text("body") and psql(f"select count(*) from auth_verification_tokens where identifier='{EMAIL}'")=="3")
    psql(f"delete from auth_verification_tokens where identifier='{EMAIL}'")

    # 4) o e-mail autorizado entra normalmente
    pg.goto(link()); wait()
    if pg.get_by_role("button",name="Pular").count(): pg.get_by_role("button",name="Pular").click()
    check("e-mail autorizado entra no Dashboard", "/entrar" not in pg.url and psql(f"select count(*) from users where email='{EMAIL}'")=="1")

    # 5) Status do sistema
    pg.goto(BASE+"/configuracoes"); wait()
    st=pg.locator("[data-system-status]")
    check("Ajustes mostra o Status do sistema com 10 itens", st.count()==1 and pg.locator("[data-status]").count()==10)
    ok_of=lambda k: pg.locator(f'[data-status="{k}"]').get_attribute("data-ok")
    check("lista de e-mails, login por e-mail, Google, cofre, push e rotina aparecem ligados", all(ok_of(k)=="1" for k in ["allowlist","email","google","crypto","push","cron"]))
    check("IA e busca em modo de teste aparecem como NÃO ligadas de verdade", ok_of("ai")=="0" and ok_of("search")=="0" and "Modo de teste" in st.inner_text())
    html=pg.content()
    check("nenhum valor de chave aparece na página", not any(s in html for s in ["e2e-secret","cron-secret","fake-secret","re_test_fake",open('/tmp/e2e-key').read().strip()]))
    check("sem alerta vermelho (fora da Vercel e com lista preenchida)", pg.locator("[data-status-alert]").count()==0)
    pg.screenshot(path=f"{OUT}/status.png", full_page=True)

    # dados de demonstração para os gráficos
    pg.get_by_role("button",name="Carregar dados de demonstração").first.click(); wait(2500)
    # 6) a CSP não quebrou as telas com gráficos, voz e service worker
    for path in ["/","/financas/radar","/relatorios","/assistente","/memoria"]:
        pg.goto(BASE+path); wait(1200)
    csp_errs=[e for e in errs if "Content Security Policy" in e or "Refused to" in e]
    check("Dashboard, Radar, Relatórios, Assistente e Memória abrem sem bloqueio da CSP", len(csp_errs)==0)
    if csp_errs: print("    ", csp_errs[:3])
    check("gráficos do Radar desenhados", pg.goto(BASE+"/financas/radar") and (wait(1500) or True) and pg.locator("svg.recharts-surface").count()>=1)
    swok=pg.evaluate("navigator.serviceWorker.getRegistration().then(r=>!!r)")
    check("service worker registrado com a CSP ativa", swok)
    b.close()
print(f"{sum(ok)}/{len(ok)}")
