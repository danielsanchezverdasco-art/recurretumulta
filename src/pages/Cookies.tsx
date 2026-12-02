import { Link } from "react-router-dom";
import { useSeo } from "@/hooks/use-seo.ts";
import { Cookie } from "lucide-react";
import SharedNavbar from "@/components/shared-navbar.tsx";
import SharedFooter from "@/components/shared-footer.tsx";
import { openCookieSettings } from "@/components/ads/adsterra-consent.ts";


export default function CookiesPage() {
  useSeo({
    title: "Política de Cookies",
    description: "Política de cookies de RecurreTuMulta.online. Qué cookies usamos, para qué y cómo puedes gestionarlas.",
    canonical: "/cookies",
    noindex: true,
    keywords: ["política cookies RecurreTuMulta", "cookies web multas DGT"],
  });

  return (
    <div className="min-h-screen bg-white text-gray-900 font-sans">
      <SharedNavbar />
      <main className="max-w-3xl mx-auto px-4 pt-[73px] pb-12 space-y-8">
        {/* Migas de pan visibles (23/10/2026) */}
        <nav aria-label="Migas de pan" className="flex items-center gap-1.5 text-xs text-gray-500">
          <Link to="/" className="hover:text-gray-900">Inicio</Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page" className="text-gray-900">Política de Cookies</span>
        </nav>

        <div className="space-y-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-red-50 rounded-xl flex items-center justify-center">
              <Cookie className="w-5 h-5 text-red-600" />
            </div>
            <h1 className="text-3xl font-black text-gray-900">{"Política de Cookies"}</h1>
            <button
              type="button"
              onClick={openCookieSettings}
              className="mt-3 rounded-lg border border-gray-300 px-3 py-1.5 text-sm font-semibold text-gray-800 hover:bg-gray-100"
            >
              Configurar cookies
            </button>
          </div>
          <p className="text-sm text-gray-500">{"Última actualización: 31 de octubre de 2026"}</p>
        </div>
        <img src="/media/cookies-web.webp" alt="Política de cookies: cómo usamos las cookies en tu navegador" className="w-full h-48 sm:h-64 object-cover rounded-2xl shadow-lg" loading="lazy" />

        <div className="prose prose-sm max-w-none text-gray-700 space-y-6">
          <section>
            <h2 className="text-xl font-black text-gray-900">¿Qué son las cookies?</h2>
            <p>Las cookies son pequeños archivos de texto que los sitios web almacenan en tu navegador. Sirven para recordar tus preferencias, analizar el tráfico y personalizar la experiencia.</p>
          </section>

          <section>
            <h2 className="text-xl font-black text-gray-900">Cookies que usamos</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse border border-gray-200 rounded-lg overflow-hidden">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="border border-gray-200 px-4 py-2 text-left font-bold">Nombre</th>
                    <th className="border border-gray-200 px-4 py-2 text-left font-bold">Proveedor</th>
                    <th className="border border-gray-200 px-4 py-2 text-left font-bold">Tipo</th>
                    <th className="border border-gray-200 px-4 py-2 text-left font-bold">Finalidad</th>
                    <th className="border border-gray-200 px-4 py-2 text-left font-bold">Duración</th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    { name: "FCCDCF, FCNEC", provider: "Google (Funding Choices, gestor de consentimiento)", type: "Técnica", purpose: "Guardan tu elección de consentimiento y que el aviso ya se mostró", duration: "Hasta 13 meses" },
                    { name: "_ga, _ga_NQD5QTRJPH", provider: "Google Analytics 4", type: "Analítica", purpose: "Estadísticas de uso (solo si aceptas analítica)", duration: "2 años" },
                    { name: "__gads, __gpi", provider: "Google AdSense", type: "Publicitaria", purpose: "Mostrar y medir anuncios, limitar su frecuencia y prevenir fraude (solo si aceptas publicidad)", duration: "13 meses" },
                    { name: "IDE, DSID", provider: "Google (DoubleClick)", type: "Publicitaria", purpose: "Anuncios personalizados y medición de su eficacia (solo si aceptas publicidad)", duration: "IDE: 13 meses en el EEE; DSID: 2 semanas" },
                    { name: "__stripe_mid, __stripe_sid", provider: "Stripe", type: "Técnica/pago", purpose: "Prevención de fraude y gestión segura de pagos (solo en el pago)", duration: "1 año / 30 minutos" },
                    { name: "Varias, según el formato", provider: "Adsterra", type: "Publicitaria", purpose: "Rellenar los huecos de anuncios, contar impresiones y espaciar repeticiones", duration: "Variable según cada cookie" },
                  ].map((c) => (
                    <tr key={c.name} className="even:bg-gray-50">
                      <td className="border border-gray-200 px-4 py-2 font-mono text-xs">{c.name}</td>
                      <td className="border border-gray-200 px-4 py-2">{c.provider}</td>
                      <td className="border border-gray-200 px-4 py-2">
                        <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                          c.type === "Técnica" || c.type === "Técnica/pago" ? "bg-blue-50 text-blue-700" :
                          c.type === "Analítica" ? "bg-green-50 text-green-700" :
                          "bg-orange-50 text-orange-700"
                        }`}>{c.type}</span>
                      </td>
                      <td className="border border-gray-200 px-4 py-2 text-xs">{c.purpose}</td>
                      <td className="border border-gray-200 px-4 py-2 text-xs">{c.duration}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section>
            <h2 className="text-xl font-black text-gray-900">Cómo gestionar las cookies</h2>
            <img src="/media/cookies-web.webp" alt="Ajustes de privacidad y cookies en un navegador web" className="w-full h-40 sm:h-52 object-cover rounded-2xl shadow mb-6" loading="lazy" />
            <p>Puedes configurar tu navegador para aceptar o rechazar cookies en cualquier momento:</p>
            <ul className="list-disc pl-5 space-y-1">
              <li><strong>Chrome:</strong> Configuración → Privacidad y seguridad → Cookies y otros datos de sitios</li>
              <li><strong>Firefox:</strong> Opciones → Privacidad y seguridad → Cookies y datos del sitio</li>
              <li><strong>Safari:</strong> Preferencias → Privacidad → Gestionar datos de sitios web</li>
              <li><strong>Edge:</strong> Configuración → Privacidad → Cookies y permisos del sitio</li>
            </ul>
            <p>Si aceptas, <strong>Google</strong> y sus socios publicitarios pueden usar cookies para mostrarte anuncios. Más información: <a href="https://policies.google.com/technologies/partner-sites" className="text-red-600 underline" target="_blank" rel="noopener noreferrer">guía de Google sobre datos en webs de socios publicitarios</a> · <a href="https://adssettings.google.com" className="text-red-600 underline" target="_blank" rel="noopener noreferrer">adssettings.google.com</a> · <a href="https://www.aboutads.info/choices/" className="text-red-600 underline" target="_blank" rel="noopener noreferrer">aboutads.info</a> · <a href="https://www.youronlinechoices.eu/" className="text-red-600 underline" target="_blank" rel="noopener noreferrer">youronlinechoices.eu</a>. Tu decisión es reversible con el botón «Configurar cookies» de esta página o del pie. Más datos sobre el tratamiento en la <Link to="/privacidad/" className="text-red-600 underline">Política de Privacidad</Link>.</p>
            <p>Google usa la cookie DART (DoubleClick) para mostrarte anuncios según tus visitas a esta y a otras webs; puedes desactivar la publicidad personalizada en cualquier momento desde la <a href="https://adssettings.google.com" className="text-red-600 underline" target="_blank" rel="noopener noreferrer">configuración de anuncios de Google</a>.</p>
            <p>Para desactivar las cookies de Google Analytics: <a href="https://tools.google.com/dlpage/gaoptout" className="text-red-600 underline" target="_blank" rel="noopener noreferrer">Google Analytics Opt-out Browser Add-on</a></p>
            <p>Con tu permiso también carga Adsterra, otra red que coloca anuncios en espacios señalados de la página. Retirar el consentimiento desde el botón de configuración detiene su actividad en tus próximas visitas.</p>
          </section>
        </div>
      </main>

      <footer className="border-t border-gray-100 py-6">
        <SharedFooter editorial={false} />
      </footer>
    </div>
  );
}
