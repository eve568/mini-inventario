"""Pruebas del servidor MCP sin base de datos: la conexión se sustituye por un doble."""

import asyncio
import importlib
import sys
import types
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).parent))

try:
    import fastmcp  # noqa: F401
    TIENE_FASTMCP = True
except ImportError:  # Permite correr la lógica en entornos sin las dependencias.
    TIENE_FASTMCP = False
    falso = types.ModuleType("fastmcp")

    class FastMCP:  # noqa: D401 - doble mínimo
        def __init__(self, name):
            self.name, self.tools = name, []

        def tool(self, fn):
            self.tools.append(fn.__name__)
            return fn

        def run(self):
            pass

    falso.FastMCP = FastMCP
    sys.modules["fastmcp"] = falso

for nombre in ("psycopg", "psycopg.rows", "dotenv"):
    try:
        importlib.import_module(nombre)
    except ImportError:
        modulo = types.ModuleType(nombre)
        modulo.connect = None
        modulo.Connection = object
        modulo.dict_row = None
        modulo.load_dotenv = lambda *_a, **_k: None
        sys.modules[nombre] = modulo

server = importlib.import_module("server")


class CursorFalso:
    def __init__(self, filas):
        self.filas, self.llamadas = filas, []

    def execute(self, sql, parametros):
        self.llamadas.append((sql, parametros))

    def fetchall(self):
        return self.filas

    def __enter__(self):
        return self

    def __exit__(self, *_):
        return False


class ConexionFalsa:
    def __init__(self, cursor):
        self._cursor = cursor

    def cursor(self):
        return self._cursor

    def __enter__(self):
        return self

    def __exit__(self, *_):
        return False


class PruebasServidor(unittest.TestCase):
    def con_filas(self, filas):
        cursor = CursorFalso(filas)
        parche = mock.patch.object(server, "_conectar", return_value=ConexionFalsa(cursor))
        parche.start()
        self.addCleanup(parche.stop)
        return cursor

    def test_buscar_usa_parametros_y_limite(self):
        cursor = self.con_filas([{"name": "Café", "sku": "CAF-1", "quantity": 3, "minimum_quantity": 5}])
        resultado = server.buscar_producto("café")
        sql, parametros = cursor.llamadas[0]
        self.assertNotIn("café", sql)
        self.assertEqual(parametros, {"patron": "%café%", "limite": 50})
        self.assertIn("limit %(limite)s", sql)
        self.assertEqual(resultado["total"], 1)

    def test_buscar_neutraliza_inyeccion_sql_y_comodines(self):
        cursor = self.con_filas([])
        server.buscar_producto("x'; drop table products; -- 100%_")
        sql, parametros = cursor.llamadas[0]
        self.assertNotIn("drop table", sql)
        self.assertEqual(parametros["patron"], "%x'; drop table products; -- 100\\%\\_%")

    def test_buscar_rechaza_texto_vacio_o_largo(self):
        with self.assertRaises(ValueError):
            server.buscar_producto("   ")
        with self.assertRaises(ValueError):
            server.buscar_producto("a" * 121)

    def test_stock_bajo_calcula_faltante(self):
        cursor = self.con_filas([{"name": "Té", "sku": "TE-1", "quantity": 1, "minimum_quantity": 4}])
        resultado = server.stock_bajo()
        sql, parametros = cursor.llamadas[0]
        self.assertIn("quantity < minimum_quantity", sql)
        self.assertEqual(parametros, {"limite": 50})
        self.assertEqual(resultado["productos"][0]["faltante"], 3)

    def test_las_consultas_son_solo_select(self):
        for sql in (server.SQL_BUSCAR, server.SQL_STOCK_BAJO):
            self.assertTrue(sql.lower().startswith("select "))
            for palabra in ("insert", "update", "delete", "drop", "alter", "grant"):
                self.assertNotIn(palabra, sql.lower())

    def test_falta_database_url_sin_mostrar_valor(self):
        with mock.patch.dict(server.os.environ, {}, clear=True):
            with self.assertRaisesRegex(RuntimeError, "Falta DATABASE_URL"):
                server._conectar()

    @unittest.skipUnless(TIENE_FASTMCP, "fastmcp no está instalado")
    def test_solo_existen_dos_herramientas(self):
        from fastmcp import Client

        async def listar():
            async with Client(server.mcp) as cliente:
                return sorted(herramienta.name for herramienta in await cliente.list_tools())

        self.assertEqual(asyncio.run(listar()), ["buscar_producto", "stock_bajo"])


if __name__ == "__main__":
    unittest.main()
