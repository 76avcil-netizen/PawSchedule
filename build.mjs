import { mkdirSync, writeFileSync } from "node:fs";
import { assets } from "./assets.mjs";

mkdirSync("dist", { recursive: true });
for (const [path, [, source]] of assets(true)) {
  if (path === "/") continue;
  let content = source;
  if (path === "/panel") {
    content = source
      .toString()
      .replace("<body", '<body data-cloud="true"')
      .replace(
        /Takvimine ulaşmak[\s\S]*?hesabın açılır\./,
        "E-posta adresine tek kullanımlık bir giriş bağlantısı gönderelim. Bu aşamada yalnızca proje ekibi giriş yapabilir.",
      )
      .replace("Giriş kodu gönder", "Giriş bağlantısı gönder")
      .replace(
        /adresine gelen 8[\s\S]*?<button id="back"/,
        'adresine gönderilen bağlantıyı 10 dakika içinde bu cihazda, aynı tarayıcıda aç. Gelen kutunu ve spam klasörünü kontrol et.</p><button id="back"',
      )
      .replace("Yeni kod iste veya adresi değiştir", "Başka adres kullan");
  }
  writeFileSync("dist" + path + (path === "/panel" ? ".html" : ""), content);
}
