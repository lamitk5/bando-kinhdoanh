package vn.bando.spatial.rent;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.fasterxml.jackson.databind.node.ObjectNode;

@RestController
@RequestMapping("/api/rent")
public class RentController {

    private final RentService service;

    public RentController(RentService service) {
        this.service = service;
    }

    @GetMapping("/summary")
    public ObjectNode summary() {
        return service.summary();
    }

    @GetMapping("/suggest")
    public ObjectNode suggest(
            @RequestParam("lat") double lat,
            @RequestParam("lon") double lon,
            @RequestParam(value = "radius_m", defaultValue = "500") int radiusM) {
        return service.suggest(lat, lon, radiusM);
    }
}
