import assert from "node:assert/strict";
import test from "node:test";
import {
  decideHtmlPlatform,
  detectProcurementPlatform,
  htmlLooksLikeLogin,
  parseVortalDocumentList,
  parseVortalTenderInfo,
  publicFileLinksFromHtml,
  vortalPublicKey,
} from "./platform-documents.js";

const vortalPublicPage = `<!DOCTYPE html>
<html lang="en" translate="no">
  <head><title>Vision</title></head>
  <body><div id="root"></div></body>
</html>`;

const vortalLoginPage = `<!DOCTYPE html>
<html>
  <body>
    <h1>Iniciar sessão</h1>
    <form>
      <input type="text" name="username" />
      <input type="password" name="password" />
      <button>Entrar</button>
    </form>
  </body>
</html>`;

const genericHtml = `<!DOCTYPE html>
<html><body><h1>Pedido rejeitado</h1><p>A página não contém o documento.</p></body></html>`;

const anogovPage = `<!DOCTYPE html>
<html><body>
  <table>
    <tr><td>Processo Concurso.zip<a href="https://www.anogov.com/cm-smfeira/decryptservlet?papId=1&amp;docId=2&amp;fichId=3" title="Download document">descarregar</a></td></tr>
    <tr><td>Caderno.pdf<a href="https://www.anogov.com/cm-smfeira/decryptservlet?papId=1&amp;docId=4&amp;fichId=5" title="Download document">descarregar</a></td></tr>
  </table>
</body></html>`;

test("Vortal public procedure links are recognised and keep the encrypted key", () => {
  const url = "https://community.vortal.biz/Public/public-tender-documents/abc123";
  assert.equal(detectProcurementPlatform(url)?.id, "vortal");
  assert.equal(vortalPublicKey(url), "abc123");
  assert.equal(decideHtmlPlatform(url, vortalPublicPage).kind, "external_platform");
});

test("Vortal login pages are classified as requiring a supplier account", () => {
  const url = "https://community.vortal.biz/Public/login";
  assert.equal(htmlLooksLikeLogin(vortalLoginPage), true);
  const decision = decideHtmlPlatform(url, vortalLoginPage);
  assert.equal(decision.kind, "requires_login");
  if (decision.kind === "requires_login") {
    assert.match(decision.message, /requer conta de fornecedor/);
  }
});

test("generic HTML without a known platform stays unresolved", () => {
  assert.equal(decideHtmlPlatform("https://example.test/ficheiro", genericHtml).kind, "unresolved");
});

test("anoGov public document pages expose downloadable file links", () => {
  const files = publicFileLinksFromHtml(anogovPage, "https://www.anogov.com/cm-smfeira/faces/app/acessoDocs.jsp");
  assert.deepEqual(files.map((file) => file.filename), ["Processo Concurso.zip", "Caderno.pdf"]);
  assert.match(files[0]?.downloadUrl ?? "", /decryptservlet/);
});

test("Vortal public JSON lists files and the contract notice", () => {
  const info = parseVortalTenderInfo({
    documentList: [],
    contractNoticeUrl: "https://community.vortal.biz/Public/contract-notice-view/PT1.NTC.1/",
    tenderInformation: { tenderIsPublished: true },
  });
  assert.equal(info.files.length, 0);
  assert.match(info.noticeUrl ?? "", /PT1\.NTC\.1/);
  const files = parseVortalDocumentList([
    { name: "Programa.zip", downloadUrl: "https://community.vortal.biz/archive/api/PublicDownload/download?token=abc" },
  ]);
  assert.equal(files[0]?.filename, "Programa.zip");
});
