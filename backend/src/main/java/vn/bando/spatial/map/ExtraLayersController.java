package vn.bando.spatial.map;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.fasterxml.jackson.databind.node.ObjectNode;

@RestController
@RequestMapping("/api/map/layers")
public class ExtraLayersController {

    private final ExtraLayersService service;

    public ExtraLayersController(ExtraLayersService service) {
        this.service = service;
    }

    @GetMapping("/summary")
    public ObjectNode summary() {
        return service.summary();
    }

    @GetMapping("/grid_500m")
    public ObjectNode grid500m() {
        return service.grid500m();
    }

    @GetMapping("/metro_stops")
    public ObjectNode metroStops() {
        return service.metroStops();
    }

    @GetMapping("/land_price")
    public ObjectNode landPrice(
            @RequestParam(value = "west", required = false) Double west,
            @RequestParam(value = "south", required = false) Double south,
            @RequestParam(value = "east", required = false) Double east,
            @RequestParam(value = "north", required = false) Double north) {
        return service.landPriceRoads(west, south, east, north);
    }

    @GetMapping("/pt_routes")
    public ObjectNode ptRoutes(@RequestParam(value = "route", required = false) String route) {
        return service.ptRoutes(route);
    }

    @GetMapping("/syt_pharmacy_ref")
    public ObjectNode sytPharmacyRef(
            @RequestParam(value = "west", required = false) Double west,
            @RequestParam(value = "south", required = false) Double south,
            @RequestParam(value = "east", required = false) Double east,
            @RequestParam(value = "north", required = false) Double north) {
        return service.sytPharmacyRef(west, south, east, north);
    }
}
