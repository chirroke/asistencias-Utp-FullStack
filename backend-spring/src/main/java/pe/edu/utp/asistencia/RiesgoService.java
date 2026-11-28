package pe.edu.utp.asistencia;

import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

@Service
public class RiesgoService {
    private final SqlRepository db;
    private final int minimo, advertencia;

    public RiesgoService(SqlRepository db,@Value("${RIESGO_MIN_SESIONES:4}") int minimo,
                         @Value("${RIESGO_ADVERTENCIA_PCT:20}") int advertencia) {
        this.db=db;
        this.minimo=Math.max(1,minimo);
        this.advertencia=advertencia;
    }

    public int umbralAdvertencia() { return advertencia; }
    public int minimoSesiones() { return minimo; }

    public List<Map<String,Object>> alumnos(UUID docente, UUID curso) {
        return db.rows("riesgoActual",docente,curso,minimo,advertencia);
    }

    public String nivel(int faltas, int total, double critico) {
        if (total < minimo) return "—";
        double porcentaje=Math.round(1000.0*faltas/total)/10.0;
        if (porcentaje>=critico) return "Crítico";
        return porcentaje>=advertencia ? "Advertencia" : "—";
    }

    public void generarAlertas(UUID curso) {
        db.rows("abrirSesion-2","riesgo:"+curso);
        for (var r : alumnos(null,curso)) {
            db.execute("""
                INSERT INTO alerta_riesgo(alumno_id,curso_id,nivel,porcentaje_asistencia,umbral_aplicado)
                SELECT :p1,:p2,CAST(:p3 AS nivel_alerta),100-CAST(:p4 AS numeric),:p5
                WHERE NOT EXISTS (SELECT 1 FROM alerta_riesgo WHERE alumno_id=:p1 AND curso_id=:p2 AND nivel=CAST(:p3 AS nivel_alerta))
                """,r.get("alumno_id"),curso,r.get("nivel"),r.get("porcentaje_faltas"),
                "critico".equals(r.get("nivel")) ? r.get("limite_critico") : advertencia);
        }
    }
}
