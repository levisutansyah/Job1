use wasm_bindgen::prelude::*;

fn replace_markers(template: &str, values: &[(&str, &str)]) -> String {
    let mut output = String::with_capacity(template.len());
    let mut remaining = template;

    while let Some(open) = remaining.find('{') {
        output.push_str(&remaining[..open]);
        let after_open = &remaining[open + 1..];
        let Some(close) = after_open.find('}') else {
            output.push_str(&remaining[open..]);
            return output;
        };

        let marker = &after_open[..close];
        if let Some((_, value)) = values.iter().find(|(key, _)| *key == marker) {
            output.push_str(value);
        } else {
            output.push('{');
            output.push_str(marker);
            output.push('}');
        }
        remaining = &after_open[close + 1..];
    }

    output.push_str(remaining);
    output
}

fn build_message(
    template: &str,
    name: &str,
    service_id: &str,
    service_label: &str,
    fleet_id: &str,
    fleet_label: &str,
    category: &str,
    passengers: &str,
    passenger_template: &str,
    pickup: &str,
    destination: &str,
    date: &str,
    phone: &str,
) -> Result<String, &'static str> {
    let is_truck = category == "truck";
    if !is_truck && category != "bus" {
        return Err("bookingInvalid");
    }

    let is_truck_service = service_id == "truck-rental";
    let valid_service = matches!(service_id, "bus-tour" | "corporate" | "events" | "truck-rental");
    let valid_fleet = match category {
        "bus" => matches!(fleet_id, "medium-bus" | "big-bus" | "executive-bus"),
        "truck" => matches!(
            fleet_id,
            "truck-black"
                | "truck-gold"
                | "truck-green"
                | "truck-lime"
                | "truck-maroon"
                | "truck-purple"
                | "truck-turquoise"
                | "truck-white"
        ),
        _ => false,
    };
    if !valid_service || !valid_fleet || is_truck != is_truck_service {
        return Err("bookingInvalid");
    }

    let passenger_details = if is_truck {
        String::new()
    } else {
        let count = passengers
            .parse::<u32>()
            .ok()
            .filter(|count| *count > 0)
            .ok_or("bookingInvalid")?;
        replace_markers(passenger_template, &[("count", &count.to_string())])
    };

    let required_fields = [
        name,
        service_label,
        fleet_label,
        pickup,
        destination,
        date,
        phone,
    ];
    if required_fields.iter().any(|field| field.trim().is_empty()) {
        return Err("bookingInvalid");
    }

    Ok(replace_markers(
        template,
        &[
            ("name", name),
            ("service", service_label),
            ("fleet", fleet_label),
            ("passengerDetails", &passenger_details),
            ("pickup", pickup),
            ("destination", destination),
            ("date", date),
            ("phone", phone),
        ],
    ))
}

#[wasm_bindgen]
pub fn build_booking_message(
    template: &str,
    name: &str,
    service_id: &str,
    service_label: &str,
    fleet_id: &str,
    fleet_label: &str,
    category: &str,
    passengers: &str,
    passenger_template: &str,
    pickup: &str,
    destination: &str,
    date: &str,
    phone: &str,
) -> Result<String, JsValue> {
    build_message(
        template,
        name,
        service_id,
        service_label,
        fleet_id,
        fleet_label,
        category,
        passengers,
        passenger_template,
        pickup,
        destination,
        date,
        phone,
    )
    .map_err(JsValue::from_str)
}

#[cfg(test)]
mod tests {
    use super::build_message;

    const TEMPLATE: &str = "Hi {name}: {service}/{fleet}{passengerDetails}; {pickup} to {destination} on {date}. Call {phone}.";

    #[test]
    fn builds_bus_message_with_passenger_count() {
        let message = build_message(
            TEMPLATE,
            "Ayu",
            "bus-tour",
            "Medium Bus",
            "medium-bus",
            "Medium Bus",
            "bus",
            "12",
            " for {count} passengers",
            "Jakarta",
            "Bandung",
            "2026-12-10",
            "+628123456789",
        )
        .unwrap();

        assert_eq!(
            message,
            "Hi Ayu: bus-tour/Medium Bus for 12 passengers; Jakarta to Bandung on 2026-12-10. Call +628123456789."
        );
    }

    #[test]
    fn builds_truck_message_without_passenger_details() {
        let message = build_message(
            TEMPLATE,
            "Ayu",
            "truck-rental",
            "Black Truck",
            "truck-black",
            "Black Truck",
            "truck",
            "",
            " for {count} passengers",
            "Jakarta",
            "Bandung",
            "2026-12-10",
            "+628123456789",
        )
        .unwrap();

        assert!(!message.contains("passengers"));
    }

    #[test]
    fn rejects_inconsistent_category_and_service() {
        let result = build_message(
            TEMPLATE,
            "Ayu",
            "bus-tour",
            "Black Truck",
            "truck-black",
            "Black Truck",
            "truck",
            "",
            " for {count} passengers",
            "Jakarta",
            "Bandung",
            "2026-12-10",
            "+628123456789",
        );

        assert_eq!(result, Err("bookingInvalid"));
    }

    #[test]
    fn does_not_interpolate_markers_inside_user_input() {
        let message = build_message(
            TEMPLATE,
            "{pickup}",
            "bus-tour",
            "Medium Bus",
            "medium-bus",
            "Medium Bus",
            "bus",
            "1",
            " for {count} passengers",
            "Jakarta",
            "Bandung",
            "2026-12-10",
            "+628123456789",
        )
        .unwrap();

        assert!(message.starts_with("Hi {pickup}:"));
    }
}
