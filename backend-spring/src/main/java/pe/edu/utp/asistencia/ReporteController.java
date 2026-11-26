package pe.edu.utp.asistencia;

import static pe.edu.utp.asistencia.Api.*;
import java.time.LocalDate;
import java.util.*;
import java.io.*;
import com.lowagie.text.*;
import com.lowagie.text.pdf.*;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.springframework.http.*;
import org.springframework.transaction.annotation.*;
import org.springframework.web.bind.annotation.*;
import java.util.List;

@RestController
@RequestMapping("/api")
@Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
public class ReporteController {
    private final SqlRepository db;
    private final RiesgoService riesgo;
    public ReporteController(SqlRepository db,RiesgoService riesgo) { this.db=db; this.riesgo=riesgo; }

    record Tabla(String nombre,List<String> columnas,List<List<Object>> filas) {}
    private static void validar(String formato,LocalDate desde,LocalDate hasta) {
        if (!Set.of("pdf","xlsx").contains(formato)) throw error(400,"Selecciona PDF o Excel.");
        if (desde!=null && hasta!=null && desde.isAfter(hasta)) throw error(400,"Revisa el rango de fechas.");
    }
    private static String asistencia(int presentes,int tardanzas,int total) {
        return total==0?"—":String.format(Locale.forLanguageTag("es-PE"),"%.1f%%",100.0*(presentes+tardanzas)/total);
    }

    @GetMapping("/admin/reporte")
    public ResponseEntity<byte[]> general(@RequestParam(defaultValue="xlsx") String formato,
            @RequestParam(required=false) UUID cursoId,@RequestParam(required=false) LocalDate desde,
            @RequestParam(required=false) LocalDate hasta) throws IOException {
        CurrentUser.get().roles("admin");
        validar(formato,desde,hasta);
        var rows=db.rows("reporteGeneral",cursoId,desde,hasta);
        if (rows.size()>500) throw error(400,"Selecciona un curso para reducir el reporte.");
        List<List<Object>> filas=new ArrayList<>();
        for (var r : rows) {
            int p=(int)number(r.get("presentes")), t=(int)number(r.get("tardanzas"));
            int total=p+t+(int)number(r.get("faltas"))+(int)number(r.get("justificadas"));
            filas.add(List.of(r.get("codigo"),r.get("nombre"),r.get("seccion"),r.get("periodo"),r.get("docente"),r.get("sesiones"),p,t,r.get("faltas"),r.get("justificadas"),asistencia(p,t,total)));
        }
        var tabla=new Tabla("Consolidado",List.of("Código","Curso","Sección","Periodo","Docente","Sesiones","Presentes","Tardanzas","Faltas","Justificadas","Asistencia"),filas);
        return archivo(formato,"general","Reporte general de asistencia",desde,hasta,List.of(tabla));
    }

    @GetMapping("/asistencia/cursos/{cursoId}/reporte")
    public ResponseEntity<byte[]> curso(@PathVariable UUID cursoId,@RequestParam(defaultValue="xlsx") String formato,
            @RequestParam(required=false) LocalDate desde,@RequestParam(required=false) LocalDate hasta) throws IOException {
        var user=CurrentUser.get();
        user.roles("docente","admin");
        validar(formato,desde,hasta);
        var course=required(db.query("SELECT codigo,nombre,seccion,docente_id,umbral_riesgo_pct FROM curso WHERE id=:p1 AND eliminado_en IS NULL",cursoId),404,"Curso no encontrado.");
        if (!user.admin() && !user.id().equals(course.get("docente_id"))) throw error(403,"No tienes acceso a este curso.");
        var sesiones=db.rows("sesionesReporte",cursoId,desde,hasta);
        if (sesiones.size()>120) throw error(400,"Reduce el rango a 120 sesiones o menos.");
        var alumnos=db.query("""
            SELECT m.alumno_id,al.codigo_alumno AS codigo,concat_ws(', ',u.apellidos,u.nombres) AS nombre
            FROM matricula m JOIN alumno al ON al.usuario_id=m.alumno_id JOIN usuario u ON u.id=m.alumno_id
            WHERE m.curso_id=:p1 AND m.estado='activa' ORDER BY u.apellidos,u.nombres
            """,cursoId);
        var registros=db.query("""
            SELECT a.alumno_id,a.sesion_id,a.estado FROM asistencia a JOIN sesion_clase s ON s.id=a.sesion_id
            WHERE s.curso_id=:p1 AND s.estado='cerrada' AND (CAST(:p2 AS date) IS NULL OR s.fecha>=:p2)
              AND (CAST(:p3 AS date) IS NULL OR s.fecha<=:p3)
            """,cursoId,desde,hasta);
        Map<Object,Map<Object,String>> porAlumno=new HashMap<>();
        for (var r : registros) porAlumno.computeIfAbsent(r.get("alumno_id"),k->new HashMap<>()).put(r.get("sesion_id"),str(r,"estado"));
        List<List<Object>> resumen=new ArrayList<>(),detalle=new ArrayList<>();
        List<String> fechas=new ArrayList<>(List.of("Código","Alumno"));
        for (var sesion:sesiones) fechas.add(str(sesion,"fecha")+" "+str(sesion,"hora"));
        for (var alumno:alumnos) {
            var estados=porAlumno.getOrDefault(alumno.get("alumno_id"),Map.of());
            List<Object> fila=new ArrayList<>(List.of(alumno.get("codigo"),alumno.get("nombre")));
            for (var sesion:sesiones) fila.add(estados.getOrDefault(sesion.get("id"),"—"));
            detalle.add(fila);
            int p=Collections.frequency(estados.values(),"presente"), t=Collections.frequency(estados.values(),"tardanza");
            int faltas=Collections.frequency(estados.values(),"falta");
            resumen.add(List.of(alumno.get("codigo"),alumno.get("nombre"),p,t,faltas,
                Collections.frequency(estados.values(),"justificada"),asistencia(p,t,sesiones.size()),
                riesgo.nivel(faltas,sesiones.size(),number(course.get("umbral_riesgo_pct")))));
        }
        String title=str(course,"codigo")+" · "+str(course,"nombre")+" · "+str(course,"seccion");
        return archivo(formato,str(course,"codigo"),title,desde,hasta,List.of(
            new Tabla("Resumen",List.of("Código","Alumno","Presentes","Tardanzas","Faltas","Justificadas","Asistencia","Riesgo"),resumen),
            new Tabla("Detalle por sesión",fechas,detalle)));
    }

    private static ResponseEntity<byte[]> archivo(String formato,String nombre,String titulo,LocalDate desde,
            LocalDate hasta,List<Tabla> tablas) throws IOException {
        String rango="Sesiones cerradas · "+Objects.toString(desde,"Inicio del periodo")+" al "+Objects.toString(hasta,"fin del periodo");
        var out=new ByteArrayOutputStream();
        boolean pdf=formato.equals("pdf");
        if (pdf) {
            var doc=new Document(PageSize.A4.rotate());
            PdfWriter.getInstance(doc,out);
            doc.open();
            doc.add(new Paragraph(titulo)); doc.add(new Paragraph(rango));
            var resumen=tablas.get(0);
            var table=new PdfPTable(resumen.columnas().size());
            table.setWidthPercentage(100); table.setSpacingBefore(12);
            for (String label:resumen.columnas()) table.addCell(new Phrase(label,FontFactory.getFont(FontFactory.HELVETICA_BOLD,9)));
            table.setHeaderRows(1);
            for (var row:resumen.filas()) for (Object v:row) table.addCell(new Phrase(v.toString(),FontFactory.getFont(FontFactory.HELVETICA,9)));
            if (resumen.filas().isEmpty()) doc.add(new Paragraph("Sin registros para los filtros seleccionados."));
            else doc.add(table);
            doc.close();
        } else try(var book=new XSSFWorkbook()) {
            var bold=book.createFont(); bold.setBold(true);
            var header=book.createCellStyle(); header.setFont(bold);
            for (var tabla:tablas) {
                var sheet=book.createSheet(tabla.nombre());
                sheet.createRow(0).createCell(0).setCellValue(titulo);
                sheet.createRow(1).createCell(0).setCellValue(rango);
                var head=sheet.createRow(3);
                for(int i=0;i<tabla.columnas().size();i++) {
                    var cell=head.createCell(i); cell.setCellValue(tabla.columnas().get(i)); cell.setCellStyle(header);
                    sheet.setColumnWidth(i,(i==1?36:19)*256);
                }
                int index=4;
                for (var valores:tabla.filas()) {
                    var row=sheet.createRow(index++);
                    for(int i=0;i<valores.size();i++) {
                        var cell=row.createCell(i); var value=valores.get(i);
                        if(value instanceof Number n) cell.setCellValue(n.doubleValue());
                        else cell.setCellValue(value.toString());
                    }
                }
                sheet.createFreezePane(2,4);
            }
            book.write(out);
        }
        String filename="asistencia_"+nombre.replaceAll("[^a-zA-Z0-9_-]","_")+"."+formato;
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).header("Content-Disposition",ContentDisposition.attachment().filename(filename).build().toString())
            .contentType(MediaType.parseMediaType(pdf?"application/pdf":"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")).body(out.toByteArray());
    }
}
