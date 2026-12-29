import type { Metadata } from "next";
import { GITHUB_URL, SITE_NAME, SITE_URL } from "@/config/constants";

export const metadata: Metadata = {
  title: "API i CLI",
  description:
    "Consulta programàtica de les dades públiques de contractació de les Illes Balears mitjançant l'API JSON/CSV o la CLI del repositori.",
};

export default function CliPage() {
  return (
    <div className="max-w-3xl mx-auto px-4 py-8">
      <h1 className="text-3xl font-bold text-gray-900 mb-3">
        API i CLI de {SITE_NAME}
      </h1>
      <p className="text-gray-700 mb-6">
        Pots consultar les dades públiques directament amb l&apos;API JSON/CSV o executant la CLI inclosa al repositori oficial.
      </p>

      <section className="mb-8">
        <h2 className="text-xl font-bold text-gray-900 mb-3">Ús directe de l&apos;API pública</h2>
        <pre className="bg-gray-900 text-gray-100 rounded-lg p-4 overflow-x-auto text-sm">
          <code>{`curl "${SITE_URL}/api/contractes?search=neteja&year=2025&page=1"
curl "${SITE_URL}/api/empreses?search=salut&page=1"
curl "${SITE_URL}/api/organismes?search=ajuntament&limit=25"
curl "${SITE_URL}/api/contractes?year=2025&format=csv"`}</code>
        </pre>
      </section>

      <section className="mb-8">
        <h2 className="text-xl font-bold text-gray-900 mb-3">CLI des del repositori oficial</h2>
        <p className="text-gray-600 mb-3">
          Per evitar executar paquets externs no verificats, recomanam clonar el repositori de {SITE_NAME} i executar la CLI localment:
        </p>
        <pre className="bg-gray-900 text-gray-100 rounded-lg p-4 overflow-x-auto text-sm">
          <code>{`git clone ${GITHUB_URL}.git
cd contractes-ib
node packages/contractes-cli/bin/contractes.js search-contracts --search "neteja" --year 2025
node packages/contractes-cli/bin/contractes.js search-companies --search "salut" --page 1
node packages/contractes-cli/bin/contractes.js search-organs --search "ajuntament" --limit 25
node packages/contractes-cli/bin/contractes.js attribution`}</code>
        </pre>
      </section>

      <section>
        <h2 className="text-xl font-bold text-gray-900 mb-3">Atribució de dades</h2>
        <p className="text-gray-700">
          Font original: Govern de les Illes Balears (CAIB), Portal de Dades Obertes. Consulta llicències i condicions d&apos;ús a:{" "}
          <a
            href="https://intranet.caib.es/opendatacataleg/"
            target="_blank"
            rel="noopener noreferrer"
            className="text-blue-600 hover:underline"
          >
            intranet.caib.es/opendatacataleg
          </a>
          .
        </p>
      </section>
    </div>
  );
}
