package pe.edu.utp.asistencia;

import static pe.edu.utp.asistencia.Api.*;
import java.time.*;
import java.util.*;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/docente/cursos/{cursoId}/programaciones")
public class ProgramacionController {
    private static final ZoneId LIMA = ZoneId.of("America/Lima");
    private final SqlRepository db;

    public ProgramacionController(SqlRepository db) { this.db = db; }

    private Map<String,Object> curso(UUID id, CurrentUser user) {
        user.roles("docente");
        var row = required(db.query("""
            SELECT c.docente_id,c.tolerancia_marcado_min,c.tolerancia_tardanza_min,p.activo,p.fecha_inicio,p.fecha_fin
            FROM curso c JOIN periodo_academico p ON p.id=c.periodo_id
            WHERE c.id=:p1 AND c.eliminado_en IS NULL
            """, id), 404, "Curso no encontrado.");
        if (!user.id().equals(row.get("docente_id"))) throw error(403,"No tienes acceso a este curso.");
        return row;
    }

    @GetMapping
    public Map<String,Object> listar(@PathVariable UUID cursoId) {
        curso(cursoId, CurrentUser.get());
        return obj("sesiones", db.query("""
            SELECT id,fecha,to_char(hora_inicio AT TIME ZONE 'America/Lima','HH24:MI') AS "horaInicio",
              to_char(hora_fin_programada AT TIME ZONE 'America/Lima','HH24:MI') AS "horaFin"
            FROM sesion_clase WHERE curso_id=:p1 AND estado='programada' ORDER BY hora_inicio
            """, cursoId));
    }

    record Solicitud(UUID sesionId, LocalDate fecha, LocalTime horaInicio, LocalTime horaFin, String motivo) {}

    @PostMapping @Transactional
    public Map<String,Object> guardar(@PathVariable UUID cursoId,@RequestBody Solicitud body) {
        var user=CurrentUser.get();
        var course=curso(cursoId,user);
        if (body.fecha()==null || body.horaInicio()==null || body.horaFin()==null || !body.horaInicio().isBefore(body.horaFin()))
            throw error(400,"Selecciona una fecha y un intervalo válido.");
        var start=body.fecha().atTime(body.horaInicio()).atZone(LIMA).toOffsetDateTime();
        var end=body.fecha().atTime(body.horaFin()).atZone(LIMA).toOffsetDateTime();
        if (!start.toInstant().isAfter(Instant.now()) || !Boolean.TRUE.equals(course.get("activo"))
            || body.fecha().isBefore((LocalDate)course.get("fecha_inicio")) || body.fecha().isAfter((LocalDate)course.get("fecha_fin")))
            throw error(400,"Selecciona un horario futuro del periodo académico activo.");
        String reason=Objects.toString(body.motivo(),"").trim();
        if (reason.length()<8 || reason.length()>1000) throw error(400,"Describe el motivo con 8 a 1000 caracteres.");
        db.rows("abrirSesion-2","horario-docente:"+user.id());
        UUID id=body.sesionId();
        Map<String,Object> original=null;
        if (id!=null) {
            original=required(db.query("SELECT fecha,hora_inicio,hora_fin_programada,estado FROM sesion_clase WHERE id=:p1 AND curso_id=:p2 FOR UPDATE",id,cursoId),404,"Clase no encontrada.");
            if (!"programada".equals(original.get("estado")) || !db.query("SELECT 1 FROM asistencia WHERE sesion_id=:p1 LIMIT 1",id).isEmpty())
                throw error(409,"Solo se puede cambiar una clase programada sin asistencias.");
        }
        if (!db.query("""
            SELECT 1 FROM sesion_clase s JOIN curso c ON c.id=s.curso_id
            WHERE c.docente_id=:p1 AND s.id IS DISTINCT FROM CAST(:p2 AS uuid)
              AND s.estado IN ('programada','activa') AND s.hora_inicio<:p3 AND s.hora_fin_programada>:p4 LIMIT 1
            """, user.id(),id,end,start).isEmpty()) throw error(409,"Tienes otra clase en este horario.");
        if (id==null) {
            id=UUID.randomUUID();
            db.execute("""
                INSERT INTO sesion_clase(id,curso_id,fecha,hora_inicio,hora_fin_programada,estado,tolerancia_marcado_min,tolerancia_tardanza_min,creado_por)
                VALUES(:p1,:p2,:p3,:p4,:p5,'programada',:p6,:p7,:p8)
                """,id,cursoId,body.fecha(),start,end,course.get("tolerancia_marcado_min"),course.get("tolerancia_tardanza_min"),user.id());
        } else {
            db.execute("UPDATE sesion_clase SET fecha=:p2,hora_inicio=:p3,hora_fin_programada=:p4,actualizado_en=now(),actualizado_por=:p5 WHERE id=:p1",id,body.fecha(),start,end,user.id());
        }
        db.execute("""
            INSERT INTO bitacora_auditoria(usuario_id,accion,entidad,entidad_id,datos_antes,datos_despues)
            VALUES(:p1,:p2,'sesion_clase',:p3,CAST(:p4 AS jsonb),CAST(:p5 AS jsonb))
            """,user.id(),original==null?"crear":"actualizar",id.toString(),original==null?null:json(original),json(body));
        return obj("sesionId",id,"mensaje",original==null?"Clase programada.":"Clase reprogramada.");
    }
}
